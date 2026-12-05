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
import { todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { newKey } from '../../sales/api/salesService';
import { qtyText } from '../../sales/view-model/billDisplay';
import {
  getPurchase,
  paySupplier,
  voidPurchase,
  type PurchaseBill,
  type PurchaseKind,
} from '../api/purchaseService';

const MODES = ['cash', 'upi', 'bank'] as const;
const MONEY = /^\d{0,10}(\.\d{0,2})?$/;

/**
 * One purchase bill, order or debit note — dev's detail: the supplier, the
 * supplier's invoice number, the lines and the server's totals, what is paid
 * and due; "Pay supplier" against this bill (a payment out, allocated to it)
 * while anything is due, and Void with a reason (Cancel for an order).
 */
export function PurchaseScreen({
  kind,
  id,
}: Readonly<{ kind: PurchaseKind; id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [bill, setBill] = useState<PurchaseBill | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<'pay' | 'void' | null>(null);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<(typeof MODES)[number]>('cash');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getPurchase(kind, id, signal)
        .then(b => {
          setBill(b);
          setFailed(false);
        })
        .catch(() => !signal?.aborted && setFailed(true))
        .finally(() => setLoading(false));
    },
    [kind, id],
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (bill) markReady('purchase');
  }, [bill]);

  const fail = (thrown: unknown) => {
    const e = toApiError(thrown);
    setError(
      e.status === 0
        ? t('common.network.offline')
        : e.message || t('app.common.errorBody'),
    );
  };
  const pay = async () => {
    if (!bill) return;
    if (!(Number(amount) > 0)) return setError(t('validation.amount.required'));
    if (Number(amount) > Number(bill.amountDue))
      return setError(
        t('purchases.list.amountToPay', { amount: formatInr(bill.amountDue) }),
      );
    setBusy(true);
    try {
      await paySupplier({
        bill,
        amount: Number(amount).toFixed(2),
        mode,
        reference,
        date: todayIst(),
        key: key.current,
      });
      key.current = newKey();
      setSheet(null);
      dispatch(
        snackbarShown({
          message: t('purchases.payment.confirm', {
            amount: rupees(Number(amount).toFixed(2)),
          }),
        }),
      );
      load();
    } catch (thrown) {
      fail(thrown);
    } finally {
      setBusy(false);
    }
  };
  const voidIt = async () => {
    if (!bill) return;
    if (reason.trim().length < 3)
      return setError(t('purchases.void.reasonRequired'));
    setBusy(true);
    try {
      await voidPurchase(kind, bill.id, reason.trim());
      setSheet(null);
      dispatch(
        snackbarShown({
          message: t('purchases.void.done', { number: bill.number ?? '' }),
        }),
      );
      load();
    } catch (thrown) {
      fail(thrown);
    } finally {
      setBusy(false);
    }
  };

  const due = bill
    ? Number(bill.amountDue) > 0 &&
      bill.status !== 'void' &&
      bill.status !== 'draft' &&
      kind === 'purchase_bill'
    : false;
  const canVoid = bill
    ? !['void', 'cancelled', 'draft', 'billed'].includes(bill.status)
    : false;
  const line = (
    label: string,
    value: string,
    testID?: string,
    strong?: boolean,
  ) => (
    <View style={styles.row}>
      <UbText
        variant={strong ? 'sectionHead' : 'body'}
        tone={strong ? 'ink' : 'ink2'}
        style={styles.flex}
      >
        {label}
      </UbText>
      <UbText
        testID={testID}
        variant={strong ? 'sectionHead' : 'rowTitle'}
        tabular
      >
        {value}
      </UbText>
    </View>
  );

  const body = (() => {
    if (!bill && failed)
      return (
        <UbEmptyState
          testID="purchase-error"
          icon="wifi"
          tone="give"
          alert
          title={t('purchases.detail.error.title')}
          description={t('purchases.detail.error.body')}
          action={
            <UbButton testID="purchase-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!bill) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    const status = bill.isOverdue ? 'overdue' : bill.status;
    return (
      <>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <View style={styles.row}>
            <UbText
              testID="purchase-who"
              variant="sectionHead"
              numberOfLines={1}
              style={styles.flex}
            >
              {bill.party?.name ?? ''}
            </UbText>
            <UbBadge
              testID="purchase-status"
              label={t(`purchases.status.${status}`)}
              tone={
                status === 'overdue' || status === 'void'
                  ? 'give'
                  : status === 'paid'
                  ? 'get'
                  : 'muted'
              }
            />
          </View>
          <UbText variant="caption" tone="muted">
            {[bill.number, shortDate(bill.documentDate, '')]
              .filter(Boolean)
              .join(' · ')}
          </UbText>
          {bill.supplierInvoiceNumber ? (
            <UbText variant="caption" tone="muted">{`${t(
              'purchases.detail.supplierInvoice',
            )} ${bill.supplierInvoiceNumber}`}</UbText>
          ) : null}
          {bill.dueOn && due ? (
            <UbText
              variant="caption"
              tone={bill.isOverdue ? 'give' : 'muted'}
            >{`${t('purchases.detail.dueOn')} ${shortDate(
              bill.dueOn,
              '',
            )}`}</UbText>
          ) : null}
          {bill.voidReason ? (
            <UbText variant="caption" tone="give">
              {bill.voidReason}
            </UbText>
          ) : null}
        </View>
        <UbText variant="sectionHead">{t('purchases.detail.items')}</UbText>
        <View>
          {bill.lines.map((l, i) => (
            <UbListRow
              key={l.id}
              testID="purchase-line"
              title={l.description}
              sub={t('purchases.detail.lineCaption', {
                qty: qtyText(l.qty),
                unit: l.unitCode,
                cost: formatInr(l.unitCost),
                code: l.taxLabel,
              })}
              amount={rupees(l.lineTotal)}
              first={i === 0}
              last={i === bill.lines.length - 1}
            />
          ))}
        </View>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">{t('purchases.detail.money')}</UbText>
          {line(t('app.sales.subtotal'), rupees(bill.subtotal))}
          {Number(bill.tax) > 0
            ? line(t('app.sales.gst'), rupees(bill.tax))
            : null}
          {line(
            t('purchases.totals.grand'),
            rupees(bill.grandTotal),
            'purchase-total',
            true,
          )}
          {/* Dev's rows: Paid and To pay on every bill that is neither a draft nor void. */}
          {bill.status !== 'draft' && bill.status !== 'void'
            ? line(t('purchases.detail.paid'), rupees(bill.amountPaid))
            : null}
          {bill.status !== 'draft' && bill.status !== 'void'
            ? line(
                t('purchases.total.toPay'),
                rupees(bill.amountDue),
                'purchase-due',
              )
            : null}
        </View>
        {due ? (
          <UbButton
            testID="purchase-pay"
            variant="give"
            fullWidth
            onPress={() => {
              setAmount(Number(bill.amountDue).toFixed(2).replace(/\.00$/, ''));
              setError(null);
              setSheet('pay');
            }}
          >
            {t('payments.record.titleOut')}
          </UbButton>
        ) : null}
        {canVoid ? (
          <UbButton
            testID="purchase-void"
            variant="text"
            fullWidth
            onPress={() => {
              setReason('');
              setError(null);
              setSheet('void');
            }}
          >
            {t('purchases.detail.void')}
          </UbButton>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-purchase"
      kind="pushed"
      title={bill?.number ?? t('nav.purchases')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'purchase-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!bill && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {body}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={
          sheet === 'void'
            ? t('purchases.void.title', { number: bill?.number ?? '' })
            : t('payments.record.titleOutFor', {
                name: bill?.party?.name ?? '',
              })
        }
        closeLabel={t('moneybook.common.close')}
      >
        <View style={styles.sheet}>
          {sheet === 'pay' ? (
            <>
              <UbField
                testID="purchase-pay-amount"
                label={t('purchases.payment.amount')}
                prefix="₹"
                value={amount}
                onChangeText={x => MONEY.test(x) && setAmount(x)}
                keyboardType="decimal-pad"
                error={error ?? undefined}
                // On a 720 px phone the keyboard covers Reference and Pay (emulator, 5 Dec): its tick pays.
                returnKeyType="done"
                onSubmitEditing={() => void pay()}
              />
              <UbChips<(typeof MODES)[number]>
                testID="purchase-pay-mode"
                chips={MODES.map(m => ({
                  value: m,
                  label: t(`ledger.mode.${m}`),
                }))}
                selected={mode}
                onSelect={setMode}
              />
              {mode !== 'cash' ? (
                <UbField
                  testID="purchase-pay-reference"
                  label={t('purchases.payment.reference')}
                  placeholder={t('purchases.payment.referencePlaceholder')}
                  value={reference}
                  onChangeText={setReference}
                  maxLength={64}
                  returnKeyType="done"
                  onSubmitEditing={() => void pay()}
                />
              ) : null}
              <UbButton
                testID="purchase-pay-save"
                variant="give"
                fullWidth
                busy={busy}
                onPress={() => void pay()}
              >
                {t('purchases.payment.confirm', {
                  amount:
                    Number(amount) > 0
                      ? rupees(Number(amount).toFixed(2))
                      : '₹0',
                })}
              </UbButton>
            </>
          ) : (
            <>
              <UbField
                testID="purchase-void-reason"
                label={t('purchases.void.reason')}
                placeholder={t('purchases.void.reasonPlaceholder')}
                value={reason}
                onChangeText={setReason}
                maxLength={160}
                error={error ?? undefined}
                onSubmitEditing={() => void voidIt()}
              />
              <UbButton
                testID="purchase-void-confirm"
                variant="give"
                fullWidth
                busy={busy}
                onPress={() => void voidIt()}
              >
                {busy
                  ? t('purchases.void.working')
                  : t('purchases.void.confirm')}
              </UbButton>
            </>
          )}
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
