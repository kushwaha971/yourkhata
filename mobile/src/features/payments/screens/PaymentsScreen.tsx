import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbTiles } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import type { ExpensePreset } from '../../expenses/types';
import { resolvePreset } from '../../expenses/view-model/expenseDisplay';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { listPayments, PAYMENT_MODES, PAYMENT_TABS, type PaymentPage, type PaymentTab } from '../api/paymentService';
import { useListExport } from '../../exports/useListExport';
import { paymentListParams } from '../api/paymentService';

const PRESETS: readonly ExpensePreset[] = ['today', 'thisWeek', 'thisMonth', 'lastMonth'];

/**
 * Payments, dev's `/payments` for the Business (`bucket=shop`): Received,
 * Paid out and Cancelled tabs, the mode filter, search, the period (This
 * month first), the server's money in and out, and each payment with who,
 * when and how.
 */
export function PaymentsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<ExpensePreset>('thisMonth');
  const [tab, setTab] = useState<PaymentTab>('all');
  const [mode, setMode] = useState<string>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState<PaymentPage | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | null>(null);
  const [loading, setLoading] = useState(false);
  const exportIcon = useListExport('/payments', paymentListParams({ tab, mode: mode || null, q, page: 1, ...resolvePreset(preset, today) }), { permission: 'reports.export', empty: !!page && !page.rows.length });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      listPayments({ tab, mode: mode || null, q, page: 1, ...resolvePreset(preset, today) }, signal)
        .then((p) => {
          setPage(p);
          setFailed(null);
        })
        .catch((thrown) => !signal?.aborted && setFailed(toApiError(thrown).status === 0 ? 'offline' : 'error'))
        .finally(() => setLoading(false));
    },
    [tab, mode, q, preset, today]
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
    if (page) markReady('payments');
  }, [page]);

  const body = (() => {
    if (!page && failed)
      return (
        <UbEmptyState
          testID="payments-error"
          icon="wifi"
          tone="give"
          alert
          title={t('payments.list.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'payments.list.error.body')}
          action={
            <UbButton testID="payments-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page) return <UbSkeleton count={5} label={t('payments.list.loading')} />;
    if (page.rows.length === 0) {
      if (page.hasAny === false) return <UbEmptyState testID="payments-book-empty" icon="cash" tone="muted" title={t('payments.empty.book')} description={t('payments.empty.bookBody')} />;
      return tab !== 'all' || mode || q.trim() ? (
        <UbEmptyState testID="payments-filtered" icon="search" tone="muted" title={t('payments.empty.filtered')} description={t('payments.empty.filteredBody')} />
      ) : (
        <UbEmptyState testID="payments-empty" icon="cash" tone="muted" title={t('payments.empty.first')} description={t('payments.empty.firstBody')} />
      );
    }
    return (
      <>
        <UbTiles
          testID="payments-totals"
          tiles={[
            { label: t('payments.tab.in'), value: formatInr(page.amountIn), tone: 'get', sub: String(page.countIn) },
            { label: t('payments.tab.out'), value: formatInr(page.amountOut), tone: 'give', sub: String(page.countOut) },
          ]}
        />
        <View>
          {page.rows.map((row, i) => {
            const voided = row.status === 'void';
            const how = row.modesCount > 1 ? t('payments.mode.plusMore', { mode: t(`ledger.mode.${row.primaryMode}`), count: row.modesCount - 1 }) : t(`ledger.mode.${row.primaryMode}`);
            return (
              <UbListRow
                key={row.id}
                testID="payment-row"
                title={row.party?.name ?? t('payments.list.quickSale')}
                sub={[row.number, shortDate(row.paymentDate, today), how].filter(Boolean).join(' · ')}
                amount={`${row.direction === 'in' ? '+' : '−'} ${rupees(row.amount)}`}
                tone={voided ? 'muted' : row.direction === 'in' ? 'get' : 'give'}
                amountBadge={voided ? <UbBadge label={t('payments.status.void')} tone="muted" /> : undefined}
                first={i === 0}
                last={i === page.rows.length - 1}
                chevron
                onPress={() => nav.push({ name: 'payment', id: row.id })}
              />
            );
          })}
        </View>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-payments" kind="pushed" title={t('nav.payments')} endIcon={exportIcon} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'payments-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={!!page && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbSearchInput testID="payments-search" value={q} onChange={setQ} placeholder={t('payments.search.placeholder')} clearLabel={t('moneybook.common.close')} />
        <UbChips<ExpensePreset> testID="payments-period" chips={PRESETS.map((p) => ({ value: p, label: t(`expenses.period.${p}`) }))} selected={preset} onSelect={setPreset} />
        <UbChips<PaymentTab> testID="payments-tab" chips={PAYMENT_TABS.map((x) => ({ value: x, label: t(`payments.tab.${x}`) }))} selected={tab} onSelect={setTab} />
        <UbChips<string> testID="payments-mode" chips={[{ value: '', label: t('payments.filter.allModes') }, ...PAYMENT_MODES.map((m) => ({ value: m, label: t(`ledger.mode.${m}`) }))]} selected={mode} onSelect={setMode} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
});
