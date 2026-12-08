import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbEmptyState,
  UbFab,
  UbListRow,
  UbPillTabs,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbSkeleton,
  UbText,
  UbTiles,
} from '../../../design-system';
import { useGreeting } from '../../businesses/components/useGreeting';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { BusinessTabs } from '../../business/components/BusinessTabs';
import { useBusinessNav } from '../../business/navigation';
import { dayLabel } from '../../moneybook/view-model/moneybookDisplay';
import { fetchParties, partyQueryChanged, selectParties } from '../redux/partiesSlice';
import type { PartyBalanceFilter, PartyRow, PartySort, PartyType } from '../types';
import { PARTY_SIDE_TONE, PARTY_SIDE_WORD, partyFilterCount, sideOfParty } from '../view-model/partyDisplay';

const SHOWS: readonly PartyBalanceFilter[] = ['all', 'owes_me', 'i_owe', 'settled'];
const SORTS: readonly PartySort[] = ['recent', 'name', 'amount'];

/**
 * Parties, as the v2 design draws it (screen 18): To collect / To pay over
 * the whole filtered set (the server's `meta.totals`, never a page sum), the
 * search pill with its filter icon, Customers / Suppliers, then the parties
 * as one card. A row opens the party's khata.
 */
export function PartiesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { query, rows, page, listStatus, stale } = useAppSelector(selectParties);
  const [search, setSearch] = useState(query.q);
  const [sheet, setSheet] = useState(false);
  const today = useMemo(() => todayIst(), []);
  const inFlight = useRef<{ abort: () => void } | null>(null);

  const load = useCallback(
    (n = 1) => {
      if (n === 1) inFlight.current?.abort();
      const request = dispatch(fetchParties({ page: n }));
      if (n === 1) inFlight.current = request;
      request.then((result) => {
        if (fetchParties.rejected.match(result) && result.payload && page)
          dispatch(snackbarShown({ message: t(result.payload.status === 0 ? 'common.network.offline' : 'app.common.errorBody') }));
      });
    },
    [dispatch, page, t]
  );

  // Typing settles for 300 ms before it asks the server.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() !== query.q) dispatch(partyQueryChanged({ q: search.trim() }));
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
    if (page) markReady('parties');
  }, [page]);

  const hasMore = !!page && page.page < page.totalPages;
  const loading = listStatus === 'loading';
  const open = useCallback((id: string) => nav.push({ name: 'party', id }), [nav]);
  const renderItem = useCallback<ListRenderItem<PartyRow>>(
    ({ item, index }) => {
      const side = sideOfParty(item.balance, query.type);
      const settled = side === 'settled';
      const sub = item.lastActivityAt ? dayLabel(item.lastActivityAt.slice(0, 10), today, t) : t('app.party.noActivity');
      return (
        <UbListRow
          testID="party-row"
          title={item.name}
          sub={sub}
          avatar={item.name}
          tone={PARTY_SIDE_TONE[side]}
          amount={settled ? t(PARTY_SIDE_WORD.settled) : rupees(item.balance)}
          amountWord={settled ? undefined : t(PARTY_SIDE_WORD[side])}
          first={index === 0}
          last={index === rows.length - 1}
          onPress={() => open(item.id)}
          accessibilityLabel={`${item.name}, ${settled ? t(PARTY_SIDE_WORD.settled) : `${rupees(item.balance)} ${t(PARTY_SIDE_WORD[side])}`}, ${sub}`}
        />
      );
    },
    [query.type, today, t, rows.length, open]
  );

  const totals = page?.totals;
  const filtered = query.q !== '' || query.balance !== 'all';
  const header = (
    <View style={styles.header}>
      {totals ? (
        <UbTiles
          testID="parties-totals"
          tiles={[
            { label: t('app.party.toCollect'), value: rupees(totals.receivable), tone: 'get' },
            { label: t('app.party.toPay'), value: rupees(totals.payable), tone: 'give' },
          ]}
        />
      ) : null}
      <UbSearchInput
        testID="parties-search"
        value={search}
        onChange={setSearch}
        placeholder={t('app.party.search')}
        clearLabel={t('moneybook.common.close')}
        filter={{ label: t('app.mb.filter'), count: partyFilterCount(query.balance, query.sort), onPress: () => setSheet(true), testID: 'parties-filter' }}
      />
      <UbPillTabs<PartyType>
        testID="parties-type"
        tabs={[
          { value: 'customer', label: t('app.party.customers') },
          { value: 'supplier', label: t('app.party.suppliers') },
        ]}
        value={query.type}
        onChange={(type) => dispatch(partyQueryChanged({ type }))}
      />
    </View>
  );

  const empty = (() => {
    if (listStatus === 'failed' && !page)
      return (
        <UbEmptyState
          testID="parties-error"
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="parties-retry" fullWidth onPress={() => load(1)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    if (filtered) return <UbEmptyState testID="parties-nomatch" icon="users" tone="muted" title={t('app.party.noMatch')} description={t('app.party.noMatchBody')} />;
    const sup = query.type === 'supplier';
    return (
      <UbEmptyState
        testID="parties-empty"
        icon="users"
        title={t(sup ? 'app.party.emptySup.title' : 'app.party.empty.title')}
        description={t(sup ? 'app.party.emptySup.body' : 'app.party.empty.body')}
        action={
          <UbButton testID="parties-add-first" fullWidth onPress={() => nav.push({ name: 'partyForm', isSupplier: query.type === 'supplier' })}>
            {t('app.party.add')}
          </UbButton>
        }
      />
    );
  })();

  // Every tab's top row: the person's avatar (profile) and the bell, as on Home (owner, 8 Dec).
  const { greeting } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'myProfile' }), onBell: () => nav.push({ name: 'notifications' }) });
  return (
    <UbScreen
      testID="screen-parties"
      title={t('nav.tab.parties')}
      account={greeting}
      footer={<BusinessTabs />}
      overlay={rows.length ? <UbFab testID="parties-add" label={t('app.party.add')} aboveTabs onPress={() => nav.push({ name: 'partyForm', isSupplier: query.type === 'supplier' })} /> : null}
    >
      <FlatList
        overScrollMode="never"
        testID="parties-list"
        data={rows}
        keyExtractor={(p) => p.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        onEndReached={() => {
          if (hasMore && !loading && page) load(page.page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={hasMore ? <ActivityIndicator style={styles.more} color={BRAND.teal} /> : <View style={styles.fabRoom} />}
        contentContainerStyle={[styles.content, !rows.length && styles.fill]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={!!page && loading} onRefresh={() => load(1)} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      />
      <UbActionSheet open={sheet} onClose={() => setSheet(false)} title={t('app.mb.filter')} closeLabel={t('moneybook.common.close')}>
        <UbText variant="fieldLabel" tone="ink2" style={styles.sheetHead}>
          {t('app.mb.show')}
        </UbText>
        {SHOWS.map((value) => (
          <UbSheetOption
            key={value}
            testID={`parties-show-${value}`}
            label={t(`app.party.show.${value}`)}
            selected={query.balance === value}
            onPress={() => {
              dispatch(partyQueryChanged({ balance: value }));
              setSheet(false);
            }}
          />
        ))}
        <UbText variant="fieldLabel" tone="ink2" style={styles.sheetHead}>
          {t('app.mb.sortBy')}
        </UbText>
        {SORTS.map((value) => (
          <UbSheetOption
            key={value}
            testID={`parties-sort-${value}`}
            label={t(`app.party.sort.${value}`)}
            selected={query.sort === value}
            onPress={() => {
              dispatch(partyQueryChanged({ sort: value }));
              setSheet(false);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 4 },
  header: { gap: 12, marginBottom: 12 },
  fill: { flexGrow: 1 },
  more: { marginVertical: 16 },
  fabRoom: { height: 88 },
  sheetHead: { marginTop: 6, marginHorizontal: 8 },
});
