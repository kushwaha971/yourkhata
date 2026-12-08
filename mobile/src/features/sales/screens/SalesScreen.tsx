import { useCallback, useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native';

import { UbBadge, UbBalanceCard, UbButton, UbDayStrip, UbEmptyState, UbFab, UbListRow, UbScreen, UbSkeleton } from '../../../design-system';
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
import { fetchBills, salesDayChanged, selectSales } from '../redux/salesSlice';
import type { BillRow } from '../types';
import { billBadge, billHow, billWho, stripDays } from '../view-model/billDisplay';

/**
 * Sales, as the v2 design draws it (screen 22): the last five days, the
 * chosen day's takings and bill count (the server's `meta.totals` for that
 * day, never a sum of the page), then that day's bills. A row opens the bill.
 */
export function SalesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { day, rows, page, listStatus, stale } = useAppSelector(selectSales);
  const today = useMemo(() => todayIst(), []);
  const days = useMemo(() => stripDays(today, t), [today, t]);
  const inFlight = useRef<{ abort: () => void } | null>(null);

  const load = useCallback(
    (n = 1) => {
      if (n === 1) inFlight.current?.abort();
      const request = dispatch(fetchBills({ page: n }));
      if (n === 1) inFlight.current = request;
      request.then((result) => {
        if (fetchBills.rejected.match(result) && result.payload && page)
          dispatch(snackbarShown({ message: t(result.payload.status === 0 ? 'common.network.offline' : 'app.common.errorBody') }));
      });
    },
    [dispatch, page, t]
  );

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);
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

  const renderItem = useCallback<ListRenderItem<BillRow>>(
    ({ item, index }) => {
      const badge = billBadge(item);
      const who = billWho(item, t);
      const sub = `${item.number} · ${billHow(item, t)}`;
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
          last={index === rows.length - 1}
          onPress={() => nav.push({ name: 'bill', id: item.id })}
          accessibilityLabel={`${who}, ${rupees(item.grandTotal)}, ${t(badge.key)}, ${sub}`}
        />
      );
    },
    [t, rows.length, nav]
  );

  const totals = page?.totals;
  const header = (
    <View style={styles.header}>
      <UbDayStrip testID="sales-day" days={days} value={day} onChange={(d) => dispatch(salesDayChanged(d))} />
      {totals ? (
        <UbBalanceCard
          testID="sales-totals"
          main={{ label: days.find((d) => d.value === day)?.label ?? '', value: rupees(totals.grandTotal) }}
          side={{ label: t('app.sales.bills'), value: String(totals.count) }}
        />
      ) : null}
    </View>
  );

  const empty = (() => {
    if (listStatus === 'failed' && !page)
      return (
        <UbEmptyState
          testID="sales-error"
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="sales-retry" fullWidth onPress={() => load(1)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page || (loading && !rows.length)) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    return (
      <UbEmptyState
        testID="sales-empty"
        icon="bill"
        title={t(day === today ? 'app.sales.empty.title' : 'app.sales.emptyDay.title')}
        description={t(day === today ? 'app.sales.empty.body' : 'app.sales.emptyDay.body')}
        action={
          <UbButton testID="sales-new-first" fullWidth onPress={newBill}>
            {t('app.sales.newBill')}
          </UbButton>
        }
      />
    );
  })();

  // Every tab's top row: the person's avatar (profile) and the bell, as on Home (owner, 8 Dec).
  const { greeting } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'myProfile' }), onBell: () => nav.push({ name: 'notifications' }) });
  return (
    <UbScreen
      testID="screen-sales"
      title={t('nav.invoices')}
      account={greeting}
      footer={<BusinessTabs />}
      overlay={rows.length ? <UbFab testID="sales-new" label={t('app.sales.newBill')} aboveTabs onPress={newBill} /> : null}
    >
      <FlatList
        overScrollMode="never"
        testID="sales-list"
        data={rows}
        keyExtractor={(b) => b.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        onEndReached={() => {
          if (hasMore && !loading && page) load(page.page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={hasMore ? <ActivityIndicator style={styles.more} color={BRAND.teal} /> : <View style={styles.fabRoom} />}
        contentContainerStyle={[styles.content, !rows.length && styles.fill]}
        refreshControl={<RefreshControl refreshing={!!page && loading && !!rows.length} onRefresh={() => load(1)} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      />
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 4 },
  header: { gap: 12, marginBottom: 12 },
  fill: { flexGrow: 1 },
  more: { marginVertical: 16 },
  fabRoom: { height: 88 },
});
