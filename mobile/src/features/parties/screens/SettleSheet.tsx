import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { toApiError } from '../../../api/client';
import {
  UbActionSheet,
  UbButton,
  UbField,
  UbSkeleton,
  UbStatusBanner,
  UbText,
} from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { rupees } from '../../../utils/money';
import { uuid4 } from '../../../utils/uuid';
import {
  balancesAfter,
  canSettle,
  checkAmount,
  settle,
  settledDocuments,
  settlementFigures,
  settlementMessage,
  type SettlementDocument,
  type SettlementFigures,
} from '../api/settlementService';
import { partySettled } from '../redux/partiesSlice';

const SHOWN = 3;

/**
 * BP-08 — "Settle two balances · No cash changes hands", the website's
 * `SettleBalancesDialog` as a sheet. Both balances are read fresh on open,
 * the amount starts at the smaller one and may not pass it, and "After this"
 * shows both results before anything is written. The server re-reads both
 * under a lock: if another phone or computer moved them, the sheet shows the
 * new figures instead of settling ones the merchant did not agree to. One key
 * per attempt, kept on a lost answer, so a retry settles once. Afterwards the
 * merchant may send the server's message on WhatsApp.
 */
export function SettleSheet({
  partyId,
  onClose,
}: Readonly<{ partyId: string; onClose: () => void }>): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const [figures, setFigures] = useState<SettlementFigures | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ id: string; amount: string } | null>(null);
  const [sending, setSending] = useState(false);
  const key = useRef(uuid4());

  useEffect(() => {
    const c = new AbortController();
    setFailed(false);
    settlementFigures(partyId, c.signal).then(
      f => {
        setFigures(f);
        setAmount(canSettle(f.maxAmount) ? f.maxAmount : '');
      },
      () => !c.signal.aborted && setFailed(true),
    );
    return () => c.abort();
  }, [partyId, attempt]);

  const name = figures?.name ?? '';
  const dual = !!figures && figures.isCustomer && figures.isSupplier;
  const settleable =
    !!figures && dual && !figures.archived && canSettle(figures.maxAmount);
  const check = figures ? checkAmount(amount, figures.maxAmount) : 'empty';

  const submit = async () => {
    if (!figures || check !== 'ok' || busy) return;
    setBusy(true);
    try {
      const s = await settle(
        { partyId, amount: amount.trim(), expected: figures },
        key.current,
      );
      key.current = uuid4();
      dispatch(partySettled());
      dispatch(
        snackbarShown({
          message: t('shopSettlement.done', { amount: rupees(s.amount), name }),
        }),
      );
      setDone(s);
    } catch (thrown) {
      const e = toApiError(thrown);
      const d = (e.details ?? {}) as Record<string, unknown>;
      if (
        (e.code === 'settlement_balances_changed' ||
          e.code === 'settlement_over_balance') &&
        typeof d.max_amount === 'string'
      ) {
        // Show what is true now; the merchant confirms again against these figures.
        const next = {
          ...figures,
          customerBalance: String(
            d.customer_balance ?? figures.customerBalance,
          ),
          supplierBalance: String(
            d.supplier_balance ?? figures.supplierBalance,
          ),
          maxAmount: d.max_amount,
        };
        setFigures(next);
        setAmount(canSettle(next.maxAmount) ? next.maxAmount : '');
        key.current = uuid4();
        dispatch(snackbarShown({ message: t('shopSettlement.changed') }));
      } else if (
        e.code === 'settlement_not_dual_role' ||
        e.code === 'party_archived'
      ) {
        key.current = uuid4();
        dispatch(
          snackbarShown({
            message: t(
              e.code === 'party_archived'
                ? 'shopSettlement.archived'
                : 'shopSettlement.notDual',
            ),
          }),
        );
        setAttempt(n => n + 1);
      } else {
        // No answer or a server fault: the same key goes with the retry.
        dispatch(
          snackbarShown({
            message:
              e.status === 0
                ? t('common.network.offline')
                : e.message || t('app.common.errorBody'),
          }),
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    if (!done) return;
    setSending(true);
    try {
      const m = await settlementMessage(
        done.id,
        locale.startsWith('hi') ? 'hi' : 'en',
      );
      const phone = m.mobile
        ? `91${m.mobile.replace(/\D/g, '').slice(-10)}`
        : '';
      await Linking.openURL(
        `https://wa.me/${phone}?text=${encodeURIComponent(m.text)}`,
      );
      onClose();
    } catch {
      dispatch(snackbarShown({ message: t('shopSettlement.messageFailed') }));
    } finally {
      setSending(false);
    }
  };

  if (done)
    return (
      <UbActionSheet
        open
        onClose={onClose}
        title={t('shopSettlement.shareTitle', { name })}
        closeLabel={t('common.action.close')}
        footer={
          <View style={styles.footer}>
            <View style={styles.flex1}>
              <UbButton
                testID="settle-done"
                variant="outline"
                fullWidth
                onPress={onClose}
              >
                {t('common.action.close')}
              </UbButton>
            </View>
            <View style={styles.flex2}>
              <UbButton
                testID="settle-send"
                fullWidth
                busy={sending}
                onPress={() => void send()}
              >
                {t('sales.share.whatsapp')}
              </UbButton>
            </View>
          </View>
        }
      >
        <UbText testID="settle-result" variant="body" tone="ink2">
          {t('shopSettlement.done', { amount: rupees(done.amount), name })}
        </UbText>
      </UbActionSheet>
    );

  const hint =
    check === 'over' && figures
      ? t('shopSettlement.overMax', { amount: rupees(figures.maxAmount) })
      : check === 'invalid' || check === 'zero'
      ? t('shopSettlement.badAmount')
      : figures
      ? t('shopSettlement.upTo', { amount: rupees(figures.maxAmount) })
      : '';
  const bad = check === 'over' || check === 'invalid' || check === 'zero';
  const after = figures ? balancesAfter(figures, amount) : null;
  const pickLine = (
    label: string,
    picks: SettlementDocument[],
    testID: string,
  ) =>
    picks.length ? (
      <View testID={testID} style={styles.picks}>
        <UbText variant="caption" tone="muted">
          {label}
        </UbText>
        <UbText variant="body" tone="ink">
          {picks
            .slice(0, SHOWN)
            .map(p => `${p.number} ${rupees(p.amountDue)}`)
            .join(' · ')}
          {picks.length > SHOWN
            ? ` ${t('shopSettlement.settlesMore', {
                count: picks.length - SHOWN,
              })}`
            : ''}
        </UbText>
      </View>
    ) : null;
  const invoices = figures
    ? settledDocuments(figures.invoices, amount, figures.maxAmount)
    : [];
  const bills = figures
    ? settledDocuments(figures.bills, amount, figures.maxAmount)
    : [];

  return (
    <UbActionSheet
      open
      onClose={onClose}
      title={t('shopSettlement.title')}
      closeLabel={t('common.action.close')}
      footer={
        <View style={styles.footer}>
          <View style={styles.flex1}>
            <UbButton
              testID="settle-keep"
              variant="outline"
              fullWidth
              disabled={busy}
              onPress={onClose}
            >
              {t('shopSettlement.keep')}
            </UbButton>
          </View>
          {settleable ? (
            <View style={styles.flex1}>
              <UbButton
                testID="settle-confirm"
                fullWidth
                busy={busy}
                disabled={check !== 'ok'}
                onPress={() => void submit()}
              >
                {check === 'ok'
                  ? t('shopSettlement.settle', {
                      amount: rupees(amount.trim()),
                    })
                  : t('shopSettlement.settlePlain')}
              </UbButton>
            </View>
          ) : null}
        </View>
      }
    >
      <View style={styles.body}>
        <UbText variant="caption" tone="muted">
          {name
            ? t('shopSettlement.subtitle', { name })
            : t('shopSettlement.noCash')}
        </UbText>
        {failed ? (
          <UbStatusBanner
            tone="give"
            title={t('shopSettlement.loadFailed')}
            action={{
              label: t('common.action.retry'),
              onPress: () => setAttempt(n => n + 1),
              testID: 'settle-retry',
            }}
          />
        ) : !figures ? (
          <UbSkeleton count={2} label={t('app.common.loading')} />
        ) : (
          <>
            <View style={styles.pair}>
              <View
                testID="settle-customer"
                style={[styles.box, { borderColor: colours.line }]}
              >
                <UbText variant="caption" tone="muted">
                  {t('shopSettlement.asCustomer')}
                </UbText>
                <UbText variant="rowTitle" tone="get">
                  {rupees(figures.customerBalance)}
                </UbText>
              </View>
              <View
                testID="settle-supplier"
                style={[styles.box, { borderColor: colours.line }]}
              >
                <UbText variant="caption" tone="muted">
                  {t('shopSettlement.asSupplier')}
                </UbText>
                <UbText variant="rowTitle" tone="give">
                  {rupees(figures.supplierBalance)}
                </UbText>
              </View>
            </View>
            {!dual ? (
              <UbStatusBanner tone="info" title={t('shopSettlement.notDual')} />
            ) : null}
            {dual && figures.archived ? (
              <UbStatusBanner
                tone="info"
                title={t('shopSettlement.archived')}
              />
            ) : null}
            {dual && !figures.archived && !canSettle(figures.maxAmount) ? (
              <UbStatusBanner tone="info" title={t('shopSettlement.nothing')} />
            ) : null}
            {settleable && after ? (
              <>
                <UbField
                  testID="settle-amount"
                  label={t('shopSettlement.amount')}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  prefix="₹"
                  error={bad ? hint : undefined}
                  hint={bad ? undefined : hint}
                />
                <View
                  testID="settle-after"
                  style={[styles.after, { backgroundColor: colours.canvas }]}
                >
                  <UbText variant="caption" tone="muted">
                    {t('shopSettlement.after')}
                  </UbText>
                  <UbText variant="body" tone="ink">
                    {`${t('shopSettlement.afterCustomer', {
                      amount: rupees(after.customerBalance),
                    })} · ${t('shopSettlement.afterSupplier', {
                      amount: rupees(after.supplierBalance),
                    })}`}
                  </UbText>
                </View>
                {invoices.length || bills.length ? (
                  <View testID="settle-documents" style={styles.docs}>
                    <UbText variant="fieldLabel" tone="ink2">
                      {t('shopSettlement.settles')}
                    </UbText>
                    {pickLine(
                      t('shopSettlement.settlesBills'),
                      invoices,
                      'settle-invoices',
                    )}
                    {pickLine(
                      t('shopSettlement.settlesPurchases'),
                      bills,
                      'settle-bills',
                    )}
                  </View>
                ) : null}
                <UbText variant="caption" tone="ink2">
                  {t('shopSettlement.honest', {
                    amount: rupees(
                      check === 'ok' ? amount.trim() : figures.maxAmount,
                    ),
                    name,
                  })}
                </UbText>
              </>
            ) : null}
          </>
        )}
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 12, paddingBottom: 8 },
  pair: { flexDirection: 'row', gap: 8 },
  box: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  after: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 2,
  },
  docs: { gap: 6 },
  picks: { gap: 2 },
  footer: { flexDirection: 'row', gap: 12 },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
});
