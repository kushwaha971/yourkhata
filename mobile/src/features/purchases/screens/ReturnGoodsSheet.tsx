import { useMemo, useRef, useState } from 'react';
import { Dimensions, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbChips, UbField, UbText, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { newKey } from '../../sales/api/salesService';
import { qtyText } from '../../sales/view-model/billDisplay';
import { DEBIT_NOTE_REASONS, issueDebitNote, returnableQty, type DebitNoteReason, type PurchaseBill } from '../api/purchaseService';

const QTY = /^\d{0,7}(\.\d{0,3})?$/;

/**
 * Dev's DebitNoteDrawer (PUR-07), "Return goods" from a recorded bill: each
 * line with what it may still send back, a reason, a note, and whether the
 * goods leave the shelf (off for a price the supplier got wrong). Issued at
 * once; the amounts are the server's, never priced here. Dated today: the
 * phone has no date picker, and a return is written the day it goes back.
 */
export function ReturnGoodsSheet({ bill, open, onClose, onIssued }: Readonly<{ bill: PurchaseBill; open: boolean; onClose: () => void; onIssued: (note: { id: string; number: string | null; grandTotal: string }) => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const [qty, setQty] = useState<Record<number, string>>({});
  const [reason, setReason] = useState<DebitNoteReason | null>(null);
  const [note, setNote] = useState('');
  const [restock, setRestock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(newKey());
  const maxHeight = useMemo(() => Dimensions.get('window').height * 0.62, []);

  const lines = bill.lines.map((line) => ({ line, left: returnableQty(line, bill.returned) }));
  const picked = lines.filter(({ line }) => Number(qty[line.lineNo] || 0) > 0);
  const over = picked.some(({ line, left }) => Number(qty[line.lineNo]) > Number(left));

  const issue = async () => {
    if (busy) return;
    if (!picked.length || over) return;
    if (!reason) return setError(t('purchases.debitNote.reasonPlaceholder'));
    setBusy(true);
    setError(null);
    try {
      const made = await issueDebitNote(
        { against_id: bill.id, document_date: todayIst(), reason, reason_note: note.trim(), restock, lines: picked.map(({ line }) => ({ bill_line_no: line.lineNo, qty: qty[line.lineNo] ?? '0' })) },
        key.current
      );
      key.current = newKey();
      onIssued(made);
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.code === 'insufficient_stock' ? t('purchases.debitNote.shortTitle') : e.status === 0 ? t('common.network.offline') : e.message || t('purchases.debitNote.error'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <UbActionSheet open={open} onClose={onClose} title={t('purchases.debitNote.title', { number: bill.number ?? '' })} closeLabel={t('moneybook.common.close')}>
      <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        <UbText variant="caption" tone="ink2">{t('purchases.debitNote.hint', { name: bill.party?.name ?? '' })}</UbText>
        {lines.map(({ line, left }) => {
          const value = qty[line.lineNo] ?? '';
          const tooMany = Number(value || 0) > Number(left);
          return (
            <UbField
              key={line.lineNo}
              testID={`return-qty-${line.lineNo}`}
              label={line.description}
              hint={tooMany ? undefined : t('purchases.debitNote.lineHint', { bought: qtyText(line.qty), left, unit: line.unitCode, cost: formatInr(line.unitCost) })}
              error={tooMany ? t('purchases.debitNote.lineHint', { bought: qtyText(line.qty), left, unit: line.unitCode, cost: formatInr(line.unitCost) }) : undefined}
              value={value}
              placeholder="0"
              editable={left !== '0'}
              keyboardType="decimal-pad"
              accessibilityLabel={t('purchases.debitNote.qtyLabel', { name: line.description })}
              onChangeText={(x) => QTY.test(x) && setQty((c) => ({ ...c, [line.lineNo]: x }))}
            />
          );
        })}
        <UbText variant="fieldLabel" tone="ink2">{t('purchases.debitNote.reasonLabel')}</UbText>
        <UbChips<DebitNoteReason> testID="return-reason" chips={DEBIT_NOTE_REASONS.map((r) => ({ value: r, label: t(`purchases.debitNote.reason.${r}`) }))} selected={(reason ?? "") as DebitNoteReason} onSelect={(r) => { setReason(r); setError(null); }} />
        <UbField testID="return-note" label={t('purchases.debitNote.noteLabel')} placeholder={t('purchases.debitNote.notePlaceholder')} value={note} onChangeText={setNote} maxLength={160} />
        <UbToggleRow testID="return-restock" label={t('purchases.debitNote.restock')} hint={t(restock ? 'purchases.debitNote.restockOn' : 'purchases.debitNote.restockOff')} value={restock} onChange={setRestock} />
        {error ? <UbText testID="return-error" variant="caption" tone="give" accessibilityLiveRegion="polite">{error}</UbText> : null}
        <View>
          <UbButton testID="return-issue" variant="give" fullWidth busy={busy} disabled={!picked.length || over} onPress={() => void issue()}>
            {busy ? t('purchases.debitNote.working') : t('purchases.debitNote.issue')}
          </UbButton>
        </View>
      </ScrollView>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({ body: { paddingVertical: 8, gap: 12 } });
