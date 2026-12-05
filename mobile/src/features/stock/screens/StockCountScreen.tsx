import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbBadge, UbButton, UbEmptyState, UbField, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { qtyText } from '../../sales/view-model/billDisplay';
import { getLines, openCount, saveCount, setLine, type CountLine, type CountSummary } from '../api/countService';

const QTY = /^\d{0,9}(\.\d{0,3})?$/;
const WHOLE = /^\d{0,9}$/;

/**
 * Stock count, dev's `/stock/count`: the business's one open count (it
 * survives a closed app), every item that keeps stock with a search, "How
 * many are on the shelf?" for each — Same when it matches the books — and
 * the running tally: counted of total, how many differ, the value change.
 * Save asks first, then writes one stock correction per difference.
 */
export function StockCountScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [count, setCount] = useState<CountSummary | null>(null);
  const [lines, setLines] = useState<CountLine[] | null>(null);
  const [q, setQ] = useState('');
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [line, setLineOpen] = useState<CountLine | null>(null);
  const [qty, setQty] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const opened = useRef(false);

  const open = useCallback(async () => {
    try {
      setCount(await openCount());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      void open();
    }
  }, [open]);
  const loadLines = useCallback(
    (signal?: AbortSignal) => {
      if (!count) return;
      setLoading(true);
      getLines(count.id, q, signal)
        .then(setLines, () => !signal?.aborted && setFailed(true))
        .finally(() => setLoading(false));
    },
    [count, q]
  );
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => loadLines(c.signal), q ? 300 : 0);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [loadLines, q]);
  useEffect(() => {
    if (lines) markReady('stock-count');
  }, [lines]);

  const put = async (l: CountLine, value: string) => {
    if (!count || value === '') return;
    setBusy(true);
    try {
      setCount(await setLine(count.id, l.itemId, value));
      setLineOpen(null);
      dispatch(snackbarShown({ message: t('stock.count.countedFor', { name: l.name }) }));
      loadLines();
    } catch (thrown) {
      const e = toApiError(thrown);
      dispatch(snackbarShown({ message: e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody') }));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!count) return;
    setBusy(true);
    try {
      await saveCount(count.id);
      setConfirm(false);
      dispatch(snackbarShown({ message: t('stock.count.done') }));
      nav.pop();
    } catch (thrown) {
      const e = toApiError(thrown);
      dispatch(snackbarShown({ message: e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody') }));
    } finally {
      setBusy(false);
    }
  };

  const tally = count
    ? [
        count.counted === 1 && count.itemsTotal === 1 ? t('stock.count.line.countedOne', { n: 1 }) : t('stock.count.line.countedOf', { n: count.counted, total: count.itemsTotal }),
        count.differ ? t(count.differ === 1 ? 'stock.count.line.differOne' : 'stock.count.line.differ', { n: count.differ }) : null,
        count.valueChange !== null && Number(count.valueChange) !== 0 ? t('stock.count.line.value', { amount: formatInr(count.valueChange) }) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  const body = (() => {
    if (failed && !lines)
      return (
        <UbEmptyState
          testID="stock-count-error"
          icon="wifi"
          tone="give"
          alert
          title={t('stock.count.error.title')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="stock-count-retry" fullWidth onPress={() => (count ? loadLines() : void open())}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!lines) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    if (lines.length === 0 && !q.trim()) return <UbEmptyState testID="stock-count-empty" icon="box" tone="muted" title={t('stock.count.empty.title')} description={t('stock.count.empty.body')} />;
    return (
      <View>
        {lines.map((l, i) => {
          const done = l.countedQty !== null;
          const diff = l.difference !== null && Number(l.difference) !== 0;
          return (
            <UbListRow
              key={l.itemId}
              testID="stock-count-line"
              title={l.name}
              sub={done ? t('stock.count.booksCounted', { books: `${qtyText(l.booksQty)} ${l.unitCode}`, counted: `${qtyText(l.countedQty!)} ${l.unitCode}` }) : t('stock.count.booksNotCounted', { books: `${qtyText(l.booksQty)} ${l.unitCode}` })}
              trailing={done ? <UbBadge label={diff ? `${Number(l.difference) > 0 ? '+' : ''}${qtyText(l.difference!)}` : t('stock.count.same')} tone={diff ? 'warn' : 'get'} /> : undefined}
              first={i === 0}
              last={i === lines.length - 1}
              chevron
              onPress={() => {
                setQty(l.countedQty !== null ? qtyText(l.countedQty) : '');
                setLineOpen(l);
              }}
            />
          );
        })}
      </View>
    );
  })();

  return (
    <UbScreen
      testID="screen-stock-count"
      kind="pushed"
      title={t('stock.count.title')}
      back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'stock-count-back' }}
      footer={
        count && count.counted > 0 ? (
          <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
            <UbButton testID="stock-count-save" fullWidth onPress={() => setConfirm(true)}>
              {t('stock.count.save')}
            </UbButton>
          </View>
        ) : undefined
      }
    >
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={!!lines && loading} onRefresh={() => loadLines()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">
          {t('stock.count.subtitle')}
        </UbText>
        {count ? (
          <UbText testID="stock-count-tally" variant="rowTitle">
            {tally}
          </UbText>
        ) : null}
        <UbSearchInput testID="stock-count-search" value={q} onChange={setQ} placeholder={t('stock.count.search')} clearLabel={t('moneybook.common.close')} />
        {body}
        <UbText variant="caption" tone="muted">
          {t('stock.count.note')}
        </UbText>
      </ScrollView>
      <UbActionSheet open={!!line} onClose={() => setLineOpen(null)} title={line?.name ?? ''} closeLabel={t('moneybook.common.close')}>
        {line ? (
          <View style={styles.sheet}>
            <UbText variant="body" tone="ink2">
              {t('stock.count.inBooks', { books: `${qtyText(line.booksQty)} ${line.unitCode}` })}
            </UbText>
            <UbField
              testID="stock-count-qty"
              label={t('stock.count.onShelf')}
              value={qty}
              onChangeText={(x) => (line.allowDecimal ? QTY : WHOLE).test(x) && setQty(x)}
              keyboardType={line.allowDecimal ? 'decimal-pad' : 'number-pad'}
              returnKeyType="done"
              onSubmitEditing={() => void put(line, qty)}
            />
            <View style={styles.row}>
              <View style={styles.flex}>
                <UbButton testID="stock-count-same" variant="outline" fullWidth busy={busy} onPress={() => void put(line, line.booksQty)}>
                  {t('stock.count.same')}
                </UbButton>
              </View>
              <View style={styles.flex}>
                <UbButton testID="stock-count-line-save" fullWidth busy={busy} onPress={() => void put(line, qty)}>
                  {t('stock.count.saveOne')}
                </UbButton>
              </View>
            </View>
          </View>
        ) : null}
      </UbActionSheet>
      <UbActionSheet open={confirm} onClose={() => setConfirm(false)} title={t('stock.count.confirm.title')} closeLabel={t('moneybook.common.close')}>
        {confirm && count ? (
          <View style={styles.sheet}>
            <UbText variant="body" tone="ink2">
              {t('stock.count.confirm.body', { count: count.differ })}
            </UbText>
            <UbButton testID="stock-count-confirm" fullWidth busy={busy} onPress={() => void save()}>
              {t('stock.count.save')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  sheet: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
