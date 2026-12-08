import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbChips, UbField, UbPillTabs, UbText, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import {
  CREDIT_NOTE_REASONS,
  draftCreditNote,
  issueCreditHeld,
  issueCreditRefund,
  refundLeft,
  type CreditNoteInput,
  type CreditNoteReason,
} from '../../flows/api/flowService';
import { newKey } from '../api/salesService';
import type { Bill } from '../types';
import { qtyText } from '../view-model/billDisplay';

const QTY = /^\d{0,7}(\.\d{0,3})?$/;

/** What a bill line may still bring back: invoiced less what credit notes returned, never below 0. */
export const returnLeft = (line: { qty: string; returnedQty: string }): string =>
  String(Math.max(0, Math.round((Number(line.qty) - Number(line.returnedQty || 0)) * 1000) / 1000));

/**
 * Dev's credit note (SAL-04), "Return items" from an issued bill: each line
 * with what may still come back, a reason, a note, whether the goods go back
 * on the shelf, and — for a saved customer — whether the rest is held on the
 * khata or handed back now. A quick sale has no khata, so its return is
 * always refunded in full, as the server requires. Amounts are the server's.
 */
export function ReturnItemsSheet({ bill, open, onClose, onIssued }: Readonly<{ bill: Bill; open: boolean; onClose: () => void; onIssued: (note: { id: string; total: string }) => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const walkIn = !bill.partyId;
  const [qty, setQty] = useState<Record<string, string>>({});
  const [reason, setReason] = useState<CreditNoteReason>('sales_return');
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(true);
  const [refund, setRefund] = useState(walkIn);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keys = useRef({ issue: newKey() });
  // A priced draft survives a failed issue, so the retry issues it rather than writing another.
  const draft = useRef<{ id: string; version: number | null; total: string } | null>(null);

  const lines = bill.lines.map((line) => ({ line, left: returnLeft(line) }));
  const picked = lines.filter(({ line }) => Number(qty[line.id] || 0) > 0);
  const over = picked.some(({ line, left }) => Number(qty[line.id]) > Number(left));

  const issue = async () => {
    if (busy || over) return;
    if (!picked.length) return setError(t('sales.creditNote.linesRequired'));
    setBusy(true);
    setError(null);
    const input: CreditNoteInput = {
      billId: bill.id,
      date: todayIst(),
      reason,
      reasonNote: note,
      restock,
      lines: picked.map(({ line }) => ({ againstLineId: line.id, qty: qty[line.id] ?? '0' })),
    };
    try {
      if (refund) {
        draft.current = draft.current ?? (await draftCreditNote(input));
        const amount = walkIn ? draft.current.total : refundLeft(draft.current.total, bill.amountDue);
        await issueCreditRefund(draft.current, { date: input.date, amount }, keys.current.issue);
        onIssued({ id: draft.current.id, total: draft.current.total });
        draft.current = null;
      } else {
        onIssued(await issueCreditHeld(input, keys.current.issue));
      }
      keys.current.issue = newKey();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.status === 0 ? t('common.network.offline') : e.message || t('sales.creditNote.error.issue'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <UbActionSheet
      open={open}
      onClose={onClose}
      title={t('sales.creditNote.newTitle', { number: bill.number })}
      closeLabel={t('moneybook.common.close')}
      footer={
        <>
          {error ? <UbText testID="credit-error" variant="caption" tone="give" accessibilityLiveRegion="polite">{error}</UbText> : null}
          <UbButton testID="credit-issue" variant="give" fullWidth busy={busy} disabled={over} onPress={() => void issue()}>
            {busy ? t('sales.creditNote.issuing') : t('sales.creditNote.issue')}
          </UbButton>
        </>
      }
    >
      <View style={styles.body}>
        <UbText variant="fieldLabel" tone="ink2">{t('sales.creditNote.linesTitle')}</UbText>
        {lines.map(({ line, left }) => {
          const value = qty[line.id] ?? '';
          const tooMany = Number(value || 0) > Number(left);
          const caption = t('sales.creditNote.lineCaption', { invoiced: qtyText(line.qty), unit: line.unitCode, returned: qtyText(line.returnedQty), rate: formatInr(line.unitPrice) });
          return (
            <UbField
              key={line.id}
              testID={`credit-qty-${line.id}`}
              label={line.description}
              hint={tooMany ? undefined : caption}
              error={tooMany ? t('sales.creditNote.upTo', { count: qtyText(left) }) : undefined}
              value={value}
              placeholder="0"
              editable={left !== '0'}
              keyboardType="decimal-pad"
              accessibilityLabel={`${t('sales.creditNote.returnQty')} · ${line.description}`}
              onChangeText={(x) => {
                if (!QTY.test(x)) return;
                setQty((c) => ({ ...c, [line.id]: x }));
                setError(null);
              }}
            />
          );
        })}
        <UbText variant="fieldLabel" tone="ink2">{t('sales.creditNote.reasonLabel')}</UbText>
        <UbChips<CreditNoteReason> testID="credit-reason" chips={CREDIT_NOTE_REASONS.map((r) => ({ value: r, label: t(`sales.creditNote.reason.${r}`) }))} selected={reason} onSelect={setReason} />
        <UbField testID="credit-note" label={t('sales.creditNote.reasonNote')} placeholder={t('sales.creditNote.reasonNotePlaceholder')} value={note} onChangeText={setNote} maxLength={160} />
        <UbToggleRow testID="credit-restock" label={t('sales.creditNote.restock')} hint={t(restock ? 'sales.creditNote.restockOn' : 'sales.creditNote.restockOff')} value={restock} onChange={setRestock} />
        {walkIn ? null : (
          <>
            <UbText variant="fieldLabel" tone="ink2">{t('sales.creditNote.settlement.label')}</UbText>
            <UbPillTabs<'hold' | 'refund'>
              testID="credit-settlement"
              tabs={[
                { value: 'hold', label: t('sales.creditNote.settlement.hold') },
                { value: 'refund', label: t('sales.creditNote.settlement.refund') },
              ]}
              value={refund ? 'refund' : 'hold'}
              onChange={(v) => setRefund(v === 'refund')}
            />
            {/* What is refunded is the server's figure, less the bill's own due: no amount is guessed here. */}
            {refund ? null : <UbText variant="caption" tone="muted">{t('sales.creditNote.settlement.holdHint')}</UbText>}
          </>
        )}
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({ body: { paddingVertical: 8, gap: 12 } });
