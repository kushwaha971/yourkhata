import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText, UbTiles, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { qtyText } from '../../sales/view-model/billDisplay';
import { getStockSummary, type StockStatus, type Summary } from '../api/stockService';
import { useListExport } from '../../exports/useListExport';

const STATUSES: readonly (StockStatus | '')[] = ['', 'in', 'low', 'out', 'negative'];
const statusWord = (s: StockStatus | ''): string => (s === '' ? 'stock.summary.filter.any' : s === 'negative' ? 'stock.summary.filter.negative' : `items.stock.${s}`);

/**
 * Stock summary, dev's `/stock/summary`: search, the stock-status filter,
 * Hide zero stock (on by default), the server's item count and stock value
 * (only when the member may see costs), and each tracked item with what is
 * on hand and what it is worth.
 */
export function StockSummaryScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StockStatus | ''>('');
  const [hideZero, setHideZero] = useState(true);
  const [data, setData] = useState<Summary | null>(null);
  // Dev's stockSummaryExportPath: the stock REPORT with the screen's own filters.
  const exportIcon = useListExport('/reports/stock-summary', { q: q.trim() || undefined, status: status || undefined, hide_zero: hideZero ? undefined : 'false', ordering: 'name' }, { permission: 'reports.export', empty: data ? data.total === 0 : true });
  const [failed, setFailed] = useState<'offline' | 'error' | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getStockSummary({ q, status, hideZero, page: 1 }, signal)
        .then((d) => {
          setData(d);
          setFailed(null);
        })
        .catch((thrown) => !signal?.aborted && setFailed(toApiError(thrown).status === 0 ? 'offline' : 'error'))
        .finally(() => setLoading(false));
    },
    [q, status, hideZero]
  );
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => load(c.signal), q ? 300 : 0);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [load, q]);
  useEffect(() => {
    if (data) markReady('stock-summary');
  }, [data]);

  const body = (() => {
    if (!data && failed)
      return (
        <UbEmptyState
          testID="stock-summary-error"
          icon="wifi"
          tone="give"
          alert
          title={t('stock.summary.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'app.common.errorBody')}
          action={
            <UbButton testID="stock-summary-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!data) return <UbSkeleton count={5} label={t('stock.summary.loading')} />;
    if (data.rows.length === 0 && data.hasAny === false)
      return (
        <UbEmptyState
          testID="stock-summary-empty"
          icon="box"
          tone="muted"
          title={t('stock.summary.empty.title')}
          description={t('stock.summary.empty.body')}
          action={
            <UbButton testID="stock-summary-items" fullWidth onPress={() => nav.pop()}>
              {t('stock.summary.empty.action')}
            </UbButton>
          }
        />
      );
    return (
      <>
        <UbTiles
          testID="stock-summary-totals"
          tiles={[
            { label: t('stock.summary.items'), value: String(data.items), tone: 'ink' },
            ...(data.value !== null ? [{ label: t('stock.summary.totalValue'), value: formatInr(data.value), tone: 'teal' as const }] : []),
          ]}
        />
        {data.value !== null ? (
          <UbText variant="caption" tone="muted">
            {t('stock.summary.valueNote')}
          </UbText>
        ) : null}
        {data.rows.length === 0 ? (
          <UbEmptyState testID="stock-summary-filtered" icon="search" tone="muted" title={t('items.list.filtered.title')} description={t('items.list.filtered.body')} />
        ) : (
          <View>
            {data.rows.map((r, i) => (
              <UbListRow
                key={r.itemId}
                testID="stock-summary-row"
                title={r.name}
                sub={[`${qtyText(r.onHand)} ${r.unitCode}`, r.category].filter(Boolean).join(' · ')}
                amount={r.value !== null ? formatInr(r.value) : undefined}
                // A badge rides the amount; with costs hidden there is no amount, so it goes in the trailing slot.
                {...{ [r.value !== null ? 'amountBadge' : 'trailing']: r.status !== 'ok' ? <UbBadge label={t(r.status === 'out' ? 'items.stock.out' : 'items.stock.low')} tone={r.status === 'out' ? 'give' : 'warn'} /> : undefined }}
                first={i === 0}
                last={i === data.rows.length - 1}
                chevron
                onPress={() => nav.push({ name: 'item', id: r.itemId })}
              />
            ))}
          </View>
        )}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-stock-summary" kind="pushed" title={t('stock.summary.title')} endIcon={exportIcon} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'stock-summary-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={!!data && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbSearchInput testID="stock-summary-search" value={q} onChange={setQ} placeholder={t('items.list.searchPlaceholder')} clearLabel={t('moneybook.common.close')} />
        <UbChips<StockStatus | ''> testID="stock-summary-status" chips={STATUSES.map((x) => ({ value: x, label: t(statusWord(x)) }))} selected={status} onSelect={setStatus} />
        <UbToggleRow testID="stock-summary-hide-zero" label={t('stock.summary.hideZero')} value={hideZero} onChange={setHideZero} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
});
