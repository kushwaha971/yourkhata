import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, RefreshControl, SectionList, StyleSheet, View, type SectionListRenderItem } from 'react-native';

import { UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbFab, UbField, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText } from '../../../design-system';
import { useGreeting } from '../../businesses/components/useGreeting';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { daysBetweenIso, todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { BusinessTabs } from '../../business/components/BusinessTabs';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { usePermissions } from '../../../hooks/usePermissions';
import { fetchBills, salesQueryChanged, selectSales } from '../redux/salesSlice';
import type { BillPreset, BillRow } from '../types';
import { useListExport } from '../../exports/useListExport';
import { billListParams, SALES_PATHS } from '../api/salesService';
import { BILL_PRESETS, queryRange, billBadge, billDays, billHow, billWho, dayInputOf, DEFAULT_BILL_PRESET, parseDayInput } from '../view-model/billDisplay';

/**
 * Bills, as the website's phone draws `/sales/invoices`: a search (number,
 * name or mobile) with a Filters button holding the period (This month by
 * default), the server's count / billed / due for exactly that, then every
 * bill in the period, newest first, under a heading per day. A row opens the
 * bill. A shop with no bill at all sees one sentence and one button.
 */
export function SalesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const colours = useColours();
  const { query, rows, page, listStatus, stale } = useAppSelector(selectSales);
  const [search, setSearch] = useState(query.q);
  const [sheet, setSheet] = useState(false);
  const today = useMemo(() => todayIst(), []);
  const inFlight = useRef<{ abort: () => void } | null>(null);
  // The website's gates (`useInvoiceList`): no read → the page says so; no write → no New bill.
  const { can, hasModule } = usePermissions();
  const canRead = hasModule('sales') && can('sales.invoice.read');
  const canWrite = hasModule('sales') && can('sales.invoice.write');

  const load = useCallback(
    (n = 1) => {
      if (!canRead) return;
      if (n === 1) inFlight.current?.abort();
      const request = dispatch(fetchBills({ page: n }));
      if (n === 1) inFlight.current = request;
      request.then((result) => {
        if (fetchBills.rejected.match(result) && result.payload && page)
          dispatch(snackbarShown({ message: t(result.payload.status === 0 ? 'common.network.offline' : 'app.common.errorBody') }));
      });
    },
    [dispatch, page, t, canRead]
  );

  // Typing settles for 300 ms before it asks the server (`INVOICE_SEARCH_DEBOUNCE_MS`).
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() !== query.q) dispatch(salesQueryChanged({ q: search.trim() }));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query.q, dispatch]);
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
    if (page) markReady('sales');
  }, [page]);

  const hasMore = !!page && page.page < page.totalPages;
  const loading = listStatus === 'loading';
  const newBill = useCallback(() => nav.push({ name: 'newBill' }), [nav]);
  const narrowed = !!query.q;
  const filterCount = query.range || query.preset !== DEFAULT_BILL_PRESET ? 1 : 0;
  // The period in words: the preset's name, or "01/12/2026 – 05/12/2026" for Between dates.
  const periodText = query.range ? `${dayInputOf(query.range.from)} – ${dayInputOf(query.range.to)}` : t(`sales.period.${query.preset}`);
  const clear = useCallback(() => {
    setSearch('');
    dispatch(salesQueryChanged({ q: '', preset: DEFAULT_BILL_PRESET, range: null }));
  }, [dispatch]);

  const sections = useMemo(() => billDays(rows).map((g) => ({ key: g.day, data: g.rows })), [rows]);
  const renderItem = useCallback<SectionListRenderItem<BillRow, { key: string; data: BillRow[] }>>(
    ({ item, index, section }) => {
      const badge = billBadge(item);
      const who = billWho(item, t);
      // A draft has no number and no Cash/Credit yet; its badge already says Draft.
      const sub = item.status === 'draft' ? undefined : `${item.number} · ${billHow(item, t)}`;
      return (
        <UbListRow
          testID="bill-row"
          title={who}
          sub={sub}
          avatar={who}
          tone="ink"
          amount={rupees(item.grandTotal)}
          amountBadge={<UbBadge label={t(badge.key)} tone={badge.tone} />}
          first={index === 0}
          last={index === section.data.length - 1}
          // The website opens a draft in the editor (`/edit`), an issued bill on its own page.
          onPress={() => nav.push(item.status === 'draft' ? { name: 'newBill', editId: item.id } : { name: 'bill', id: item.id })}
          accessibilityLabel={[who, rupees(item.grandTotal), t(badge.key), sub].filter(Boolean).join(', ')}
        />
      );
    },
    [t, nav]
  );
  const dayHead = (day: string) => {
    const d = daysBetweenIso(day, today);
    return d === 0 ? t('moneybook.day.today') : d === 1 ? t('moneybook.day.yesterday') : shortDate(day, today);
  };

  const emptyBook = listStatus === 'loaded' && !rows.length && page?.hasAny === false;
  const totals = page?.totals;
  const header = emptyBook ? undefined : (
    <UbSearchInput
      testID="sales-search"
      value={search}
      onChange={setSearch}
      placeholder={t('sales.search.placeholder')}
      clearLabel={t('moneybook.common.close')}
      filter={{ label: t('common.filters.title'), count: filterCount, onPress: () => setSheet(true), testID: 'sales-filter' }}
    />
  );
  // "This month · 12 bills · ₹18,450 billed · ₹2,300 due" — the server's figures for the filtered set.
  const summary =
    totals && rows.length ? (
      <View testID="sales-totals" style={styles.summary}>
        <UbText variant="caption" tone="ink2" style={styles.strong}>
          {`${periodText} · ${t('sales.total.count')} ${totals.count.toLocaleString('en-IN')} · `}
        </UbText>
        <UbText variant="caption" tone="ink2">
          {`${t('sales.total.billed')} ${rupees(totals.grandTotal)} · `}
        </UbText>
        <UbText variant="caption" tone={Number(totals.amountDue) > 0 ? 'get' : 'muted'}>
          {`${t('sales.total.due')} ${rupees(totals.amountDue)}`}
        </UbText>
      </View>
    ) : null;

  const empty = (() => {
    if (listStatus === 'failed' && !page)
      return (
        <UbEmptyState
          testID="sales-error"
          icon="wifi"
          tone="give"
          alert
          title={t('sales.list.error.title')}
          description={t('sales.list.error.body')}
          action={
            <UbButton testID="sales-retry" fullWidth onPress={() => load(1)}>
              {t('common.action.retry')}
            </UbButton>
          }
        />
      );
    if (!page || (loading && !rows.length)) return <UbSkeleton count={5} label={t('sales.list.loading')} />;
    if (emptyBook)
      return (
        <UbEmptyState
          testID="sales-empty"
          icon="bill"
          title={t('sales.empty.first')}
          description={t('sales.empty.firstBody')}
          action={
            canWrite ? (
              <UbButton testID="sales-new-first" fullWidth onPress={newBill}>
                {t('sales.newBill')}
              </UbButton>
            ) : undefined
          }
        />
      );
    return (
      <UbEmptyState
        testID="sales-nomatch"
        icon="search"
        tone="muted"
        title={t('sales.empty.filtered')}
        description={t(narrowed ? 'sales.empty.filteredBody' : 'app.sales.emptyPeriod', { period: periodText })}
        action={
          narrowed || filterCount ? (
            <UbButton testID="sales-clear" variant="outline" fullWidth onPress={clear}>
              {t('common.action.clearFilters')}
            </UbButton>
          ) : canWrite ? (
            <UbButton testID="sales-new-first" fullWidth onPress={newBill}>
              {t('sales.newBill')}
            </UbButton>
          ) : undefined
        }
      />
    );
  })();

  // Every tab's top row: the person's avatar (profile) and the bell, as on Home (owner, 8 Dec).
  const exportIcon = useListExport(SALES_PATHS.LIST, billListParams({ ...queryRange(query, today), q: query.q, page: 1 }), {
    permission: 'reports.export',
    empty: listStatus === 'loaded' && !rows.length,
  });
  const { greeting } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'myProfile' }), onBell: () => nav.push({ name: 'notifications' }) });
  if (!canRead)
    return (
      <UbScreen testID="screen-sales" title={t('sales.list.title')} account={greeting && { ...greeting, icons: exportIcon ? [exportIcon] : [] }} footer={<BusinessTabs />}>
        <View style={[styles.content, styles.fill]}>
          <UbEmptyState testID="sales-no-access" icon="bill" tone="muted" title={t('sales.noAccess.title')} description={t('sales.noAccess.body')} />
        </View>
      </UbScreen>
    );
  return (
    <UbScreen
      testID="screen-sales"
      title={t('sales.list.title')}
      account={greeting && { ...greeting, icons: exportIcon ? [exportIcon] : [] }}
      header={header}
      footer={<BusinessTabs />}
      overlay={rows.length && canWrite ? <UbFab testID="sales-new" label={t('sales.newBill')} aboveTabs onPress={newBill} /> : null}
    >
      <SectionList
        overScrollMode="never"
        testID="sales-list"
        sections={sections}
        keyExtractor={(b) => b.id}
        renderItem={renderItem}
        renderSectionHeader={({ section }) => (
          <UbText testID="sales-day" variant="fieldLabel" tone="ink2" style={[styles.day, { backgroundColor: colours.canvas }]}>
            {dayHead(section.key)}
          </UbText>
        )}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={summary ?? undefined}
        ListEmptyComponent={empty}
        onEndReached={() => {
          if (hasMore && !loading && page) load(page.page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={hasMore ? <ActivityIndicator style={styles.more} color={BRAND.teal} /> : <View style={styles.fabRoom} />}
        contentContainerStyle={[styles.content, !rows.length && styles.fill]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={!!page && loading && !!rows.length} onRefresh={() => load(1)} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      />
      {sheet ? (
        <BillFilterSheet
          preset={query.preset}
          range={query.range ?? null}
          onApply={(preset, range) => dispatch(salesQueryChanged({ preset, range }))}
          onClose={() => setSheet(false)}
        />
      ) : null}
    </UbScreen>
  );
}

type DayRange = { from: string; to: string };

/**
 * The website's phone filter sheet for bills: the period chips, then Between
 * dates (From, To, no later than today), applied on "Apply"; Reset goes back
 * to This month. Typing a date lets go of the chip, and a chip clears the
 * dates — the website's single `preset`, where Between dates is `custom`.
 * No date-picker package (ADR-021): the dates are typed, dd/mm/yyyy.
 */
function BillFilterSheet({ preset, range, onApply, onClose }: Readonly<{ preset: BillPreset; range: DayRange | null; onApply: (p: BillPreset, r: DayRange | null) => void; onClose: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(preset);
  const [from, setFrom] = useState(range ? dayInputOf(range.from) : '');
  const [to, setTo] = useState(range ? dayInputOf(range.to) : '');
  const [tried, setTried] = useState(false);
  const custom = !!(from || to);
  const today = todayIst();
  const check = (text: string): string | undefined => {
    if (!text) return custom ? t('app.sales.rangeBoth') : undefined;
    const iso = parseDayInput(text);
    if (!iso) return t('app.sales.dateBad');
    return iso > today ? t('app.sales.dateFuture') : undefined;
  };
  const fromError = check(from);
  const toError = check(to);
  const orderError = !fromError && !toError && custom && (parseDayInput(from) ?? '') > (parseDayInput(to) ?? '') ? t('app.sales.rangeOrder') : undefined;
  const apply = () => {
    if (!custom) {
      onApply(draft, null);
      onClose();
      return;
    }
    setTried(true);
    // On a small phone the keyboard leaves room for the fields only: put it away so the error is seen (emulator, 720x1280).
    if (fromError || toError || orderError) {
      Keyboard.dismiss();
      return;
    }
    onApply(preset, { from: parseDayInput(from) as string, to: parseDayInput(to) as string });
    onClose();
  };
  return (
    <UbActionSheet
      open
      onClose={onClose}
      title={t('common.filters.title')}
      closeLabel={t('common.action.close')}
      footer={
        <View style={styles.footer}>
          <View style={styles.flex1}>
            <UbButton
              testID="sales-filter-reset"
              variant="outline"
              fullWidth
              onPress={() => {
                setDraft(DEFAULT_BILL_PRESET);
                setFrom('');
                setTo('');
                setTried(false);
              }}
            >
              {t('common.action.reset')}
            </UbButton>
          </View>
          <View style={styles.flex2}>
            <UbButton testID="sales-filter-apply" fullWidth onPress={apply}>
              {t('common.action.apply')}
            </UbButton>
          </View>
        </View>
      }
    >
      <View style={styles.sheetBody}>
        <UbText variant="fieldLabel" tone="ink2" style={styles.head}>
          {t('sales.period.label')}
        </UbText>
        <UbChips<BillPreset>
          testID="sales-period"
          // While dates are typed no period chip is lit (the website's `custom`).
          selected={custom ? ('' as BillPreset) : draft}
          onSelect={(p) => {
            setDraft(p);
            setFrom('');
            setTo('');
            setTried(false);
          }}
          chips={BILL_PRESETS.map((p) => ({ value: p, label: t(`sales.period.${p}`) }))}
        />
        <UbText variant="fieldLabel" tone="ink2" style={styles.head}>
          {t('sales.period.between')}
        </UbText>
        <View style={styles.footer}>
          <View style={styles.flex1}>
            <UbField testID="sales-from" label={t('sales.period.from')} value={from} onChangeText={setFrom} placeholder="dd/mm/yyyy" keyboardType="numbers-and-punctuation" maxLength={10} hint={tried ? undefined : t('app.sales.dateHint')} error={tried ? fromError ?? orderError : undefined} />
          </View>
          <View style={styles.flex1}>
            <UbField testID="sales-to" label={t('sales.period.to')} value={to} onChangeText={setTo} placeholder="dd/mm/yyyy" keyboardType="numbers-and-punctuation" maxLength={10} error={tried ? toError : undefined} />
          </View>
        </View>
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 12 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', paddingHorizontal: 4, columnGap: 6 },
  strong: { fontWeight: '700' },
  day: { paddingTop: 14, paddingBottom: 8, paddingHorizontal: 4 },
  fill: { flexGrow: 1 },
  more: { marginVertical: 16 },
  fabRoom: { height: 88 },
  footer: { flexDirection: 'row', gap: 12 },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  sheetBody: { gap: 10, paddingBottom: 8 },
  head: { marginTop: 6, marginHorizontal: 4 },
});
