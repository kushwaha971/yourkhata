import { useRef, useState } from 'react';

import { UbActionSheet, UbButton, UbField, UbFormBody, UbFormTitle, UbPillTabs, UbScreen, UbSelectField, UbSheetOption, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { todayIst } from '../../../utils/dates';
import { useBusinessNav } from '../../business/navigation';
import { newKey } from '../../sales/api/salesService';
import { adjustStock, selectItems } from '../redux/itemsSlice';
import type { AdjustReason } from '../types';
import { qtyText } from '../view-model/itemDisplay';

const REASONS: readonly AdjustReason[] = ['damage', 'theft', 'count', 'personal_use', 'other'];
const SIGNED = /^-?\d{0,10}(\.\d{0,3})?$/;
const QTY = /^\d{0,10}(\.\d{0,3})?$/;

/**
 * Adjust stock, the web's `StockAdjustmentDrawer` for the one item it was
 * opened from: "Adjust by" a signed quantity or "Set to" what was counted
 * (resolved here to the difference, FR-5), a reason, and a note — required
 * for Other, as on the web. On hand → After is shown before posting.
 */
export function StockAdjustScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { item } = useAppSelector(selectItems);
  const shown = item?.id === id ? item : null;
  const [mode, setMode] = useState<'by' | 'to'>('by');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState<AdjustReason | null>(null);
  const [note, setNote] = useState('');
  const [sheet, setSheet] = useState(false);
  const [errors, setErrors] = useState<{ qty?: string; reason?: string; note?: string }>({});
  const [saving, setSaving] = useState(false);
  const key = useRef(newKey());

  const onHand = Number(shown?.onHand ?? 0);
  const delta = qty === '' || qty === '-' ? null : mode === 'by' ? Number(qty) : Number(qty) - onHand;
  const after = delta === null ? null : onHand + delta;

  const save = async (): Promise<void> => {
    if (!shown) return;
    const next: typeof errors = {};
    if (delta === null) next.qty = t('stock.adjust.line.qty.required');
    else if (delta === 0) next.qty = t('stock.adjust.line.qty.noChange');
    if (!reason) next.reason = t('stock.adjust.reason.required');
    if (reason === 'other' && !note.trim()) next.note = t('stock.adjust.note.required');
    if (Object.keys(next).length || delta === null || !reason) return setErrors(next);
    setSaving(true);
    const result = await dispatch(
      adjustStock({ itemId: shown.id, qty: String(Number(delta.toFixed(3))), reason, note, date: todayIst(), unitCost: shown.avgCost ?? shown.purchasePrice, key: key.current })
    );
    setSaving(false);
    if (adjustStock.fulfilled.match(result)) {
      dispatch(snackbarShown({ message: t('stock.adjust.posted', { number: result.payload }) }));
      nav.pop();
      return;
    }
    const fields = result.payload?.details as Record<string, string[]> | undefined;
    setErrors({ qty: fields?.['lines.0.qty']?.[0] ?? (result.payload?.status === 0 ? t('common.network.offline') : (result.payload?.message ?? t('app.common.errorBody'))) });
  };

  return (
    <UbScreen
      testID="screen-stock-adjust"
      kind="form"
      back={{ label: t('moneybook.common.close'), onPress: nav.pop, close: true, testID: 'adjust-close' }}
    >
      <UbFormBody
        footer={
          <UbButton testID="adjust-post" fullWidth busy={saving} onPress={() => void save()}>
            {t(saving ? 'stock.adjust.posting' : 'stock.adjust.post')}
          </UbButton>
        }
      >
        <UbFormTitle title={t('items.detail.adjust')} sub={shown?.name} />
        <UbPillTabs<'by' | 'to'>
          testID="adjust-mode"
          tabs={[
            { value: 'by', label: t('stock.adjust.mode.by') },
            { value: 'to', label: t('stock.adjust.mode.to') },
          ]}
          value={mode}
          onChange={(m) => {
            setMode(m);
            setQty('');
          }}
        />
        <UbField
          testID="adjust-qty"
          label={t('stock.adjust.col.qty')}
          placeholder={t(mode === 'by' ? 'stock.adjust.qty.by.placeholder' : 'stock.adjust.qty.setTo.placeholder')}
          value={qty}
          onChangeText={(x) => {
            if ((mode === 'by' ? SIGNED : QTY).test(x)) setQty(x);
            setErrors((e) => ({ ...e, qty: undefined }));
          }}
          error={errors.qty}
          // No autoFocus: on a 720 px phone the keyboard scrolled "Adjust by / Set to"
          // off the screen, and a count typed in the wrong mode added 36 bags (emulator, 5 Dec).
          keyboardType={mode === 'by' ? 'numbers-and-punctuation' : 'decimal-pad'}
        />
        {shown ? (
          <UbText testID="adjust-after" variant="body" tone="ink2">
            {`${t('stock.adjust.col.onHand')} ${qtyText(String(onHand))} → ${t('stock.adjust.col.after')} ${after === null ? '—' : qtyText(String(after))} ${shown.unit.code}`}
          </UbText>
        ) : null}
        <UbSelectField
          testID="adjust-reason"
          label={t('stock.adjust.reason.label')}
          value={reason ? t(`stock.adjust.reason.${reason}`) : undefined}
          placeholder={t('stock.adjust.reason.placeholder')}
          error={errors.reason}
          onPress={() => setSheet(true)}
        />
        <UbField
          testID="adjust-note"
          label={t('stock.adjust.note.label')}
          placeholder={t('stock.adjust.note.placeholder')}
          value={note}
          onChangeText={(x) => {
            setNote(x);
            setErrors((e) => ({ ...e, note: undefined }));
          }}
          error={errors.note}
          maxLength={200}
        />
      </UbFormBody>
      <UbActionSheet open={sheet} onClose={() => setSheet(false)} title={t('stock.adjust.reason.label')} closeLabel={t('moneybook.common.close')}>
        {REASONS.map((r) => (
          <UbSheetOption
            key={r}
            testID={`adjust-reason-${r}`}
            label={t(`stock.adjust.reason.${r}`)}
            selected={reason === r}
            onPress={() => {
              setReason(r);
              setErrors((e) => ({ ...e, reason: undefined }));
              setSheet(false);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}
