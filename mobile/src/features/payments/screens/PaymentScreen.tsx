import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { newKey } from '../../sales/api/salesService';
import { getPayment, voidPayment, type Payment } from '../api/paymentService';

const QUICK = [
  'duplicate',
  'wrongAmount',
  'wrongParty',
  'chequeBounced',
  'refunded',
] as const;

/**
 * One payment — dev's receipt: who, when, the amount and how it was paid,
 * the bills it settled and what it kept as advance; Cancel receipt with
 * dev's quick reasons or the merchant's own (3–160 characters), keeping
 * the number and showing it as Cancelled.
 */
export function PaymentScreen({
  id,
}: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [p, setP] = useState<Payment | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getPayment(id, signal)
        .then(x => {
          setP(x);
          setFailed(false);
        })
        .catch(() => !signal?.aborted && setFailed(true))
        .finally(() => setLoading(false));
    },
    [id],
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (p) markReady('payment');
  }, [p]);

  const cancel = async () => {
    if (!p) return;
    if (reason.trim().length < 3)
      return setError(t('payments.void.reason.required'));
    setBusy(true);
    try {
      await voidPayment(p.id, reason.trim(), key.current);
      setSheet(false);
      dispatch(
        snackbarShown({
          message: t('payments.void.done', { number: p.number }),
        }),
      );
      load();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(
        e.status === 0
          ? t('common.network.offline')
          : e.message || t('payments.void.error'),
      );
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (!p && failed)
      return (
        <UbEmptyState
          testID="payment-error"
          icon="wifi"
          tone="give"
          alert
          title={t('payments.receipt.error.title')}
          description={t('payments.receipt.error.body')}
        />
      );
    if (!p) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    const voided = p.status === 'void';
    return (
      <>
        {voided ? (
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            <UbBadge label={t('payments.status.void')} tone="give" />
            {p.voidedAt ? (
              <UbText variant="body">
                {t('payments.void.banner', {
                  date: shortDate(p.voidedAt.slice(0, 10), ''),
                })}
              </UbText>
            ) : null}
            {p.voidReason ? (
              <UbText variant="caption" tone="muted">
                {t('payments.void.bannerReason', { reason: p.voidReason })}
              </UbText>
            ) : null}
          </View>
        ) : null}
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText testID="payment-who" variant="sectionHead">
            {p.party?.name ?? t('payments.list.quickSale')}
          </UbText>
          <UbText variant="caption" tone="muted">{`${t(
            `payments.direction.${p.direction}`,
          )} · ${shortDate(p.paymentDate, '')}`}</UbText>
          <View style={styles.row}>
            <UbText variant="body" tone="ink2" style={styles.flex}>
              {t('payments.receipt.amount')}
            </UbText>
            <UbText
              testID="payment-amount"
              variant="sectionHead"
              tabular
              tone={p.direction === 'in' ? 'get' : 'give'}
            >
              {rupees(p.amount)}
            </UbText>
          </View>
          <UbText variant="caption" tone="muted">
            {`${t('payments.mode.heading')}: ${p.modes
              .map(
                m =>
                  `${t(`ledger.mode.${m.mode}`)} ${rupees(m.amount)}${
                    m.reference ? ` (${m.reference})` : ''
                  }`,
              )
              .join(' · ')}`}
          </UbText>
          {p.note ? <UbText variant="body">{p.note}</UbText> : null}
        </View>
        {p.allocations.length ? (
          <>
            <UbText variant="sectionHead">
              {t('payments.receipt.settledHeading')}
            </UbText>
            <View>
              {p.allocations.map((a, i) => (
                <UbListRow
                  key={`${a.documentId}-${i}`}
                  testID="payment-allocation"
                  title={a.number ?? a.label ?? ''}
                  amount={rupees(a.amount)}
                  first={i === 0}
                  last={i === p.allocations.length - 1}
                />
              ))}
            </View>
          </>
        ) : null}
        {Number(p.unallocated) > 0 ? (
          <UbText testID="payment-advance" variant="body" tone="ink2">
            {t('payments.advance', {
              amount: rupees(p.unallocated).replace('₹', ''),
            })}
          </UbText>
        ) : null}
        {!voided ? (
          <UbButton
            testID="payment-void"
            variant="text"
            fullWidth
            onPress={() => {
              setReason('');
              setError(null);
              setSheet(true);
            }}
          >
            {t('payments.void.action')}
          </UbButton>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-payment"
      kind="pushed"
      title={p?.number ?? t('nav.payments')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'payment-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!p && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {body}
      </ScrollView>
      <UbActionSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={t('payments.void.title', { number: p?.number ?? '' })}
        closeLabel={t('payments.void.keep')}
      >
        <View style={styles.sheet}>
          <UbText variant="body" tone="ink2">
            {t('payments.void.desc')}
          </UbText>
          <UbChips<string>
            testID="payment-void-quick"
            chips={QUICK.map(k => ({
              value: t(`payments.void.reason.${k}`),
              label: t(`payments.void.reason.${k}`),
            }))}
            selected={reason}
            onSelect={setReason}
          />
          <UbField
            testID="payment-void-reason"
            label={t('payments.void.reason')}
            placeholder={t('payments.void.reason.placeholder')}
            value={reason}
            onChangeText={x => {
              setReason(x);
              setError(null);
            }}
            maxLength={160}
            error={error ?? undefined}
            onSubmitEditing={() => void cancel()}
          />
          <UbButton
            testID="payment-void-confirm"
            variant="give"
            fullWidth
            busy={busy}
            onPress={() => void cancel()}
          >
            {busy ? t('payments.void.working') : t('payments.void.confirm')}
          </UbButton>
        </View>
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  sheet: { padding: 16, gap: 12 },
});
