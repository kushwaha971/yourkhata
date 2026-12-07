import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { qtyText } from '../../sales/view-model/billDisplay';
import { getExpiry, type ExpiryRow, type ExpiryWindow } from '../api/expiryService';

/**
 * Expiry, dev's `/stock/expiry` for a business with `batches` (medical):
 * batches with stock that have expired or will within 30, 60 or 90 days,
 * earliest first, with the server's count on each window and the stock value
 * at risk. A batch shows its medicine, batch number, when it expires, how
 * much is left, its value and distributor; tapping it opens the purchase bill
 * it came on, where it goes back to the distributor.
 */
export function ExpiryScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = todayIst();
  const [within, setWithin] = useState<ExpiryWindow>('30');
  const [data, setData] = useState<{ rows: readonly ExpiryRow[]; counts: Record<ExpiryWindow, number> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    setData((d) => d && { ...d, rows: [] });
    getExpiry(within, c.signal).then((d) => { setData(d); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [within, nonce]);
  useEffect(() => {
    if (data) markReady('expiry');
  }, [data]);

  const label = (k: ExpiryWindow, words: string) => (data ? `${words} · ${data.counts[k]}` : words);
  const rows = data?.rows ?? [];
  const value = rows.reduce((s, r) => s + Number(r.value ?? 0), 0);
  const anyValue = rows.some((r) => r.value !== null);
  // Dev's phone: one Return button for every batch shown; one debit note answers one bill, so they must share it.
  const bills = new Set(rows.map((r) => r.purchaseId).filter(Boolean));
  const returnBill = bills.size === 1 ? ([...bills][0] as string) : null;

  const body = (() => {
    if (!data && failed) return <UbEmptyState testID="expiry-error" icon="wifi" tone="give" alert title={t('app.common.error')} description={t('app.common.errorBody')} action={<UbButton testID="expiry-retry" fullWidth onPress={reload}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!data) return <UbSkeleton count={4} label={t('stock.expiry.loading')} />;
    if (!rows.length) return <UbEmptyState testID="expiry-empty" icon="box" title={t('stock.expiry.empty.title')} description={t('stock.expiry.empty.body')} />;
    return (
      <>
        {anyValue ? <UbText testID="expiry-value" variant="rowTitle">{t('stock.expiry.value', { amount: rupees(value.toFixed(2)) })}</UbText> : null}
        <View>
          {rows.map((r, i) => (
            <UbListRow key={`${r.item.id}-${r.batchNo}`} testID="expiry-row" title={r.item.name}
              sub={[t('stock.expiry.batch', { batch: r.batchNo }), t('stock.expiry.left', { qty: qtyText(r.qty) }), r.value !== null ? rupees(r.value) : null, r.supplier].filter(Boolean).join(' · ')}
              trailing={<UbBadge tone={r.days < 0 ? 'give' : r.days <= 30 ? 'warn' : 'muted'} label={r.days < 0 ? t('stock.expiry.expiredOn', { date: shortDate(r.expiry, today) }) : t('stock.expiry.inDays', { n: r.days })} />}
              first={i === 0} last={i === rows.length - 1} chevron={!!r.purchaseId}
              onPress={r.purchaseId ? () => nav.push({ name: 'purchase', kind: 'purchase_bill', id: r.purchaseId ?? '' }) : undefined} />
          ))}
        </View>
        {bills.size > 1 ? <UbText testID="expiry-return-hint" variant="caption" tone="muted">{t('stock.expiry.returnOneBill')}</UbText> : null}
        <UbButton testID="expiry-return" variant="outline" fullWidth disabled={!returnBill}
          onPress={() => returnBill && nav.push({ name: 'purchase', kind: 'purchase_bill', id: returnBill, returnGoods: true })}>
          {t('stock.expiry.returnPhone')}
        </UbButton>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-expiry" kind="pushed" title={t('stock.expiry.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'expiry-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('stock.expiry.subtitle')}</UbText>
        <UbChips<ExpiryWindow> testID="expiry-window" selected={within} onSelect={setWithin}
          chips={[{ value: 'expired', label: label('expired', t('stock.expiry.expired')) }, { value: '30', label: label('30', t('stock.expiry.next30')) }, { value: '60', label: label('60', t('stock.expiry.days', { n: 60 })) }, { value: '90', label: label('90', t('stock.expiry.days', { n: 90 })) }]} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({ list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 } });
