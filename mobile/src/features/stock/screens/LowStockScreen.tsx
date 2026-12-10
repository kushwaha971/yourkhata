import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbTiles } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { qtyText } from '../../sales/view-model/billDisplay';
import { getLowStock, type LowRow } from '../api/stockService';
import { useListExport } from '../../exports/useListExport';

/**
 * Low stock, dev's `/stock/low`: what is at or below its reorder point, low
 * and out counted by the server, each item in dev's words ("4 left · reorder
 * at 10", "Out of stock"), its purchase price and the server's suggested
 * quantity; a row opens the item, where stock is adjusted.
 */
export function LowStockScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const [data, setData] = useState<{ rows: LowRow[]; total: number; low: number; out: number } | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | null>(null);
  const [loading, setLoading] = useState(false);
  // Dev's lowStockExportPath: the stock report narrowed to low and out.
  const exportIcon = useListExport('/reports/stock-summary', { status: 'short', hide_zero: 'false' }, { permission: 'reports.export', empty: !data?.rows.length });

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    getLowStock(1, signal)
      .then((d) => {
        setData(d);
        setFailed(null);
      })
      .catch((thrown) => !signal?.aborted && setFailed(toApiError(thrown).status === 0 ? 'offline' : 'error'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (data) markReady('low-stock');
  }, [data]);

  const words = (r: LowRow) => {
    if (r.status === 'out') return t('stock.low.words.out');
    const left = t('stock.low.words.left', { qty: `${qtyText(r.onHand)} ${r.unitCode}` });
    return r.reorderPoint ? t('stock.low.words.withReorder', { left, qty: qtyText(r.reorderPoint) }) : left;
  };

  const body = (() => {
    if (!data && failed)
      return (
        <UbEmptyState
          testID="low-stock-error"
          icon="wifi"
          tone="give"
          alert
          title={t('stock.low.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'app.common.errorBody')}
          action={
            <UbButton testID="low-stock-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!data) return <UbSkeleton count={5} label={t('stock.low.loading')} />;
    if (data.rows.length === 0) return <UbEmptyState testID="low-stock-empty" icon="check" tone="get" title={t('stock.low.empty.title')} description={t('stock.low.empty.body')} />;
    return (
      <>
        <UbTiles
          testID="low-stock-totals"
          tiles={[
            { label: t('items.stock.low'), value: String(data.low), tone: 'warn' },
            { label: t('items.stock.out'), value: String(data.out), tone: 'give' },
          ]}
        />
        <View>
          {data.rows.map((r, i) => (
            <UbListRow
              key={r.itemId}
              testID="low-stock-row"
              title={r.name}
              sub={[words(r), r.lastPurchaseCost ? t('stock.low.lastCostCaption', { price: formatInr(r.lastPurchaseCost) }) : null].filter(Boolean).join(' · ')}
              amount={`${qtyText(r.suggestedQty)} ${r.unitCode}`}
              amountWord={t('stock.low.col.suggested')}
              amountWordMuted
              amountBadge={<UbBadge label={t(r.status === 'out' ? 'items.stock.out' : 'items.stock.low')} tone={r.status === 'out' ? 'give' : 'warn'} />}
              first={i === 0}
              last={i === data.rows.length - 1}
              chevron
              onPress={() => nav.push({ name: 'item', id: r.itemId })}
            />
          ))}
        </View>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-low-stock" kind="pushed" title={t('stock.low.title')} endIcon={exportIcon} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'low-stock-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={!!data && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
});
