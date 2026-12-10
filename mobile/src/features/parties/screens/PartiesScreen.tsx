import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Linking,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type ListRenderItem,
} from 'react-native';

import {
  UbButton,
  UbChips,
  UbEmptyState,
  UbFab,
  UbListRow,
  UbRowAction,
  UbScreen,
  UbSearchInput,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { useGreeting } from '../../businesses/components/useGreeting';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { BusinessTabs } from '../../business/components/BusinessTabs';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { logReminder, reminderPreview } from '../api/partyService';
import {
  fetchParties,
  partyQueryChanged,
  partyReminded,
  selectParties,
} from '../redux/partiesSlice';
import type { PartyQuery, PartyRow, PartyType } from '../types';
import {
  PARTY_SIDE_TONE,
  partyFilterCount,
  rowAction,
  shopActivityKey,
  shopAgeView,
  sideOfParty,
} from '../view-model/partyDisplay';

import { usePermissions } from '../../../hooks/usePermissions';
import { SettleSheet } from './SettleSheet';
import { PartyFilterSheet } from './PartyFilterSheet';
import { useListExport } from '../../exports/useListExport';
import { listParams, PARTY_PATHS } from '../api/partyService';

type Quick = '' | 'owes' | 'late' | 'advance' | 'settled';

/**
 * Customers and Suppliers — the website's two Shop pages (`/customers`,
 * `/suppliers`, `PartyListPageContent` with `book=shop`), one list each with
 * its type FIXED (DEC-019), never a toggle between them.
 *
 * As the website draws it on a phone (Counter Mode): the search with a
 * Filters button, the quick chips with the server's counts (All · To collect
 * · Late · Paid you in advance · Settled), the count line "₹18,450 to collect
 * · Showing 5 of 1,760", then the people. Each row says how late the oldest
 * bill is, what the last Business activity was, and offers its one action —
 * Remind a customer who owes, Pay a supplier you owe. The filter sheet is a
 * draft until "Show N customers" is pressed.
 */
export function PartiesScreen({
  type,
  onBack,
}: Readonly<{ type: PartyType; onBack?: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const colours = useColours();
  const { query, rows, page, listStatus, stale } =
    useAppSelector(selectParties).lists[type];
  const supplier = type === 'supplier';
  const [search, setSearch] = useState(query.q);
  const [sheet, setSheet] = useState(false);
  const [reminding, setReminding] = useState<string | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  // The website's gates (`PartyListPageContent`): hidden, not disabled; the server still enforces.
  const { can, hasModule } = usePermissions();
  const canWrite = can('parties.party.write');
  const allowed = useMemo(
    () => ({
      remind: can('ledger.entry.read') && can('ledger.reminder.write'),
      pay: can('payments.payment.write'),
      settle:
        can('payments.payment.write') &&
        can('parties.party.read') &&
        hasModule('payments') &&
        hasModule('sales') &&
        hasModule('purchases'),
    }),
    [can, hasModule],
  );
  const today = useMemo(() => todayIst(), []);
  const inFlight = useRef<{ abort: () => void } | null>(null);
  const change = useCallback(
    (c: Partial<PartyQuery>) =>
      dispatch(partyQueryChanged({ type, change: c })),
    [dispatch, type],
  );

  const load = useCallback(
    (n = 1) => {
      if (n === 1) inFlight.current?.abort();
      const request = dispatch(fetchParties({ type, page: n }));
      if (n === 1) inFlight.current = request;
      request.then(result => {
        if (fetchParties.rejected.match(result) && result.payload && page)
          dispatch(
            snackbarShown({
              message: t(
                result.payload.status === 0
                  ? 'common.network.offline'
                  : 'app.common.errorBody',
              ),
            }),
          );
      });
    },
    [dispatch, page, t, type],
  );

  // Typing settles for 300 ms before it asks the server.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() !== query.q) change({ q: search.trim() });
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query.q, change]);

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  useEffect(() => {
    if (stale) load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);
  useEffect(() => () => inFlight.current?.abort(), []);
  useEffect(() => {
    if (page) markReady('parties');
  }, [page]);

  const owesValue = supplier ? 'i_owe' : 'owes_me';
  const advanceValue = supplier ? 'owes_me' : 'i_owe';
  const quick: Quick =
    query.late === 'overdue'
      ? 'late'
      : query.balance === owesValue
      ? 'owes'
      : query.balance === advanceValue
      ? 'advance'
      : query.balance === 'settled'
      ? 'settled'
      : '';
  const pickQuick = (q: Quick) => {
    // Tapping the pressed chip lets go of it, as the website's chips do.
    if (q === quick || q === '') return change({ balance: '', late: '' });
    if (q === 'late') return change({ late: 'overdue', balance: '' });
    change({
      balance:
        q === 'owes' ? owesValue : q === 'advance' ? advanceValue : 'settled',
      late: '',
    });
  };

  const remind = useCallback(
    async (row: PartyRow) => {
      setReminding(row.id);
      try {
        const { text } = await reminderPreview(row.id);
        const phone = `91${row.mobile.replace(/\D/g, '').slice(-10)}`;
        await Linking.openURL(
          `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
        );
        await logReminder(row.id, text);
        dispatch(partyReminded());
      } catch {
        dispatch(snackbarShown({ message: t('app.common.errorBody') }));
      } finally {
        setReminding(null);
      }
    },
    [dispatch, t],
  );

  const hasMore = !!page && page.page < page.totalPages;
  const loading = listStatus === 'loading';
  const open = useCallback(
    (id: string) => nav.push({ name: 'party', id }),
    [nav],
  );
  const renderItem = useCallback<ListRenderItem<PartyRow>>(
    ({ item, index }) => {
      const side = sideOfParty(item.balance, type);
      const settled = side === 'settled';
      const age = shopAgeView(item, type);
      const ageText = t(
        age.key,
        age.count != null ? { count: age.count } : undefined,
      );
      const at = item.shop?.lastActivityAt ?? item.lastActivityAt;
      const activity = at
        ? `${t(shopActivityKey(item.shop?.lastActivityKind))} · ${shortDate(
            at.slice(0, 10),
            today,
          )}`
        : t('parties.list.shop.noActivity');
      const both = supplier ? item.isCustomer : item.isSupplier;
      const action = rowAction(item, type, allowed);
      const actionLabel =
        action === 'settle'
          ? t('parties.list.shop.settle')
          : action === 'pay'
          ? t('parties.list.supplier.pay')
          : action === 'remind'
          ? t('parties.list.shop.remind')
          : '';
      return (
        <UbListRow
          testID="party-row"
          title={item.name}
          sub={settled ? activity : `${ageText} · ${activity}`}
          note={
            both
              ? t(
                  supplier
                    ? 'parties.list.supplier.alsoCustomer'
                    : 'parties.list.shop.alsoSupplier',
                )
              : undefined
          }
          avatar={item.name}
          tone={PARTY_SIDE_TONE[side]}
          amount={
            settled ? t('parties.list.balance.settled') : rupees(item.balance)
          }
          amountWord={
            settled
              ? undefined
              : t(
                  side === 'collect'
                    ? 'parties.list.shop.owes'
                    : side === 'pay'
                    ? 'parties.list.supplier.owes'
                    : supplier
                    ? 'parties.list.supplier.advance'
                    : 'parties.list.shop.credit',
                )
          }
          amountBadge={
            action ? (
              <UbRowAction
                testID={`party-${action}`}
                label={actionLabel}
                busy={reminding === item.id}
                accessibilityLabel={
                  action === 'settle'
                    ? t('parties.list.shop.settleLabel', { name: item.name })
                    : `${actionLabel} · ${item.name}`
                }
                onPress={() => {
                  if (action === 'settle') setSettling(item.id);
                  else if (action === 'pay')
                    nav.push({
                      name: 'partyEntry',
                      id: item.id,
                      partyName: item.name,
                      out: true,
                    });
                  else void remind(item);
                }}
              />
            ) : undefined
          }
          first={index === 0}
          last={index === rows.length - 1}
          onPress={() => open(item.id)}
          accessibilityLabel={`${item.name}, ${
            settled ? t('parties.list.balance.settled') : rupees(item.balance)
          }, ${ageText}, ${activity}`}
        />
      );
    },
    [
      type,
      supplier,
      today,
      t,
      rows.length,
      open,
      nav,
      remind,
      reminding,
      allowed,
    ],
  );

  const counts = page?.counts;
  const totals = page?.totals;
  const chip = (label: string, n: number | undefined) =>
    n == null ? label : `${label} · ${n.toLocaleString('en-IN')}`;
  const filterCount = partyFilterCount(query);
  const header = (
    <View style={styles.tools}>
      <UbSearchInput
        testID="parties-search"
        value={search}
        onChange={setSearch}
        placeholder={t('parties.list.shop.search')}
        clearLabel={t('moneybook.common.close')}
        filter={{
          label: t('common.filters.title'),
          count: filterCount,
          onPress: () => setSheet(true),
          testID: 'parties-filter',
        }}
      />
      <UbChips<Quick>
        testID="parties-quick"
        selected={quick}
        onSelect={pickQuick}
        chips={[
          { value: '', label: chip(t('parties.list.filter.any'), counts?.all) },
          {
            value: 'owes',
            label: chip(
              t(
                supplier
                  ? 'parties.list.supplier.owes'
                  : 'parties.list.shop.owes',
              ),
              counts?.owes,
            ),
          },
          ...(counts
            ? [
                {
                  value: 'late' as const,
                  label: chip(t('parties.list.shop.late'), counts.late),
                },
              ]
            : []),
          {
            value: 'advance',
            label: chip(
              t(
                supplier
                  ? 'parties.list.supplier.advance'
                  : 'parties.list.shop.credit',
              ),
              counts?.advance,
            ),
          },
          { value: 'settled', label: t('parties.list.balance.settled') },
        ]}
      />
    </View>
  );

  // "₹18,450 to collect · Showing 5 of 1,760" — the website's phone count line; the amount filters.
  const countLine =
    page && rows.length ? (
      <View testID="parties-count-line" style={styles.countLine}>
        {totals ? (
          <Pressable
            testID="parties-total"
            accessibilityRole="button"
            accessibilityLabel={t(
              supplier
                ? 'parties.list.shop.toPay.action'
                : 'parties.list.shop.toCollect.action',
            )}
            hitSlop={10}
            onPress={() =>
              change({
                balance: query.balance === owesValue ? '' : owesValue,
                late: '',
              })
            }
          >
            <UbText
              variant="caption"
              tone={supplier ? 'give' : 'get'}
              style={styles.countStrong}
            >
              {t(`parties.list.countLine.${type}.primaryPhone`, {
                amount: rupees(supplier ? totals.payable : totals.receivable),
              })}
            </UbText>
          </Pressable>
        ) : null}
        <UbText variant="caption" tone="muted">
          {totals ? ' · ' : ''}
          {counts
            ? t('parties.list.countLine.showingPhone', {
                n: page.total.toLocaleString('en-IN'),
                total: counts.all.toLocaleString('en-IN'),
              })
            : t(`parties.list.countLine.${type}.count`, {
                n: page.total.toLocaleString('en-IN'),
                count: page.total,
              })}
        </UbText>
      </View>
    ) : undefined;

  const add = () => nav.push({ name: 'partyForm', isSupplier: supplier });
  const clearAll = () => {
    setSearch('');
    change({ q: '', balance: '', late: '', tag: '', status: 'active' });
  };
  const empty = (() => {
    if (listStatus === 'failed' && !page)
      return (
        <UbEmptyState
          testID="parties-error"
          icon="wifi"
          tone="give"
          alert
          title={t(
            supplier ? 'parties.list.supplier.error' : 'app.common.error',
          )}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="parties-retry" fullWidth onPress={() => load(1)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page)
      return (
        <UbSkeleton
          count={6}
          label={t(
            supplier ? 'parties.list.supplier.loading' : 'app.common.loading',
          )}
        />
      );
    const narrowed =
      query.balance !== '' || query.late !== '' || query.tag !== '';
    // Archived is the only narrowing: nobody archived is its own sentence (website UAT D7).
    if (query.status === 'archived' && !narrowed && !query.q)
      return (
        <UbEmptyState
          testID="parties-archived-empty"
          icon="users"
          tone="muted"
          title={t('parties.list.empty.archived.title')}
          description={t('parties.list.empty.archived.body')}
        />
      );
    if (query.q)
      return (
        <UbEmptyState
          testID="parties-nomatch"
          icon="search"
          tone="muted"
          title={t(
            supplier
              ? 'parties.list.supplier.empty.searchTitle'
              : 'parties.list.empty.filtered.searchTitle',
            { q: query.q },
          )}
          description={t('parties.list.empty.filtered.searchBody')}
          action={
            canWrite ? (
              <UbButton testID="parties-add-searched" fullWidth onPress={add}>
                {t('parties.list.empty.filtered.add', { name: query.q })}
              </UbButton>
            ) : undefined
          }
        />
      );
    if (narrowed || query.status === 'archived')
      return (
        <UbEmptyState
          testID="parties-nomatch"
          icon="filter"
          tone="muted"
          title={t(
            supplier
              ? 'parties.list.supplier.empty.chipsTitle'
              : 'parties.list.empty.filtered.chipsTitle',
          )}
          description={t('parties.list.empty.filtered.chipsBody')}
          action={
            <UbButton
              testID="parties-clear"
              variant="outline"
              fullWidth
              onPress={clearAll}
            >
              {t('common.action.clearFilters')}
            </UbButton>
          }
        />
      );
    return (
      <UbEmptyState
        testID="parties-empty"
        icon="users"
        title={t(
          supplier
            ? 'parties.list.supplier.empty.title'
            : 'parties.list.empty.firstUse.title',
        )}
        description={t(
          supplier
            ? 'parties.list.supplier.empty.body'
            : 'parties.list.shop.empty.body',
        )}
        action={
          canWrite ? (
            <UbButton testID="parties-add-first" fullWidth onPress={add}>
              {t(
                supplier
                  ? 'parties.list.supplier.add'
                  : 'parties.list.customer.add',
              )}
            </UbButton>
          ) : undefined
        }
      />
    );
  })();

  // Dev's party list: Export with the list's own filters, `parties.party.export`.
  const exportIcon = useListExport(PARTY_PATHS.LIST, listParams(type, query), { permission: 'parties.party.export', empty: listStatus === 'loaded' && !rows.length });
  // A tab's top row: the person's avatar (profile) and the bell, as on Home (owner, 8 Dec).
  const { greeting } = useGreeting({
    title: '',
    onProfile: () => nav.push({ name: 'myProfile' }),
    onBell: () => nav.push({ name: 'notifications' }),
  });
  const title = t(
    supplier ? 'parties.list.supplier.title' : 'parties.list.customer.title',
  );
  return (
    <UbScreen
      testID={supplier ? 'screen-suppliers' : 'screen-parties'}
      title={title}
      kind={onBack ? 'pushed' : 'tab'}
      back={
        onBack
          ? {
              label: t('app.common.back'),
              onPress: onBack,
              testID: 'suppliers-back',
            }
          : undefined
      }
      account={onBack || !greeting ? undefined : { ...greeting, icons: [...(supplier ? [] : [{ icon: 'filter' as const, label: t('parties.tags.filter.manage'), onPress: () => nav.push({ name: 'tags' }), testID: 'parties-tags' }]), ...(exportIcon ? [exportIcon] : [])] }}
      endIcon={onBack ? exportIcon : undefined}
      header={header}
      footer={onBack ? undefined : <BusinessTabs />}
      overlay={
        rows.length && canWrite ? (
          <UbFab
            testID="parties-add"
            label={t(
              supplier
                ? 'parties.list.supplier.add'
                : 'parties.list.customer.add',
            )}
            aboveTabs={!onBack}
            onPress={add}
          />
        ) : null
      }
    >
      <FlatList
        overScrollMode="never"
        testID="parties-list"
        data={rows}
        keyExtractor={p => p.id}
        renderItem={renderItem}
        ListHeaderComponent={countLine}
        ListEmptyComponent={empty}
        onEndReached={() => {
          if (hasMore && !loading && page) load(page.page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          hasMore ? (
            <ActivityIndicator style={styles.more} color={BRAND.teal} />
          ) : (
            <View style={styles.fabRoom} />
          )
        }
        contentContainerStyle={[
          styles.content,
          { backgroundColor: colours.canvas },
          !rows.length && styles.fill,
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={!!page && loading}
            onRefresh={() => load(1)}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      />
      {settling ? (
        <SettleSheet partyId={settling} onClose={() => setSettling(null)} />
      ) : null}
      {sheet ? (
        <PartyFilterSheet
          type={type}
          query={query}
          onApply={change}
          onClose={() => setSheet(false)}
        />
      ) : null}
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  tools: { gap: 12 },
  content: { paddingHorizontal: 16, paddingTop: 12 },
  countLine: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingBottom: 10,
    paddingHorizontal: 4,
  },
  countStrong: { fontWeight: '700' },
  fill: { flexGrow: 1 },
  more: { marginVertical: 16 },
  fabRoom: { height: 88 },
});
