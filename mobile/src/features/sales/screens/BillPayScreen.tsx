import { useRef, useState } from 'react';

import { AmountEntryForm } from '../../../components/AmountEntryForm';
import { UbScreen } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { newKey } from '../api/salesService';
import { payBill, selectSales } from '../redux/salesSlice';
import { billWho } from '../view-model/billDisplay';

/**
 * Got money against one bill: the shared amount form, starting at what the
 * bill still owes, posted as a cash receipt allocated to THIS bill — so the
 * bill turns Paid and the party's khata moves by the same amount. More than
 * is left is refused here, before the server has to.
 */
export function BillPayScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { bill } = useAppSelector(selectSales);
  const shown = bill?.id === id ? bill : null;
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // One key per receipt, reused if the answer is lost and Save is tapped again.
  const key = useRef(newKey());

  const save = async (entry: { amount: string; entryDate: string }): Promise<void> => {
    if (!shown) return;
    if (Number(entry.amount) > Number(shown.amountDue)) {
      setError(t('app.sales.payTooMuch', { amount: rupees(shown.amountDue) }));
      return;
    }
    setSaving(true);
    const result = await dispatch(payBill({ bill: shown, amount: entry.amount, date: entry.entryDate, key: key.current }));
    setSaving(false);
    if (payBill.fulfilled.match(result)) {
      dispatch(snackbarShown({ message: t('app.party.entry.saved', { amount: rupees(entry.amount), name: billWho(shown, t) }) }));
      nav.pop();
      return;
    }
    const fields = result.payload?.details as Record<string, string[]> | undefined;
    setError(fields?.amount?.[0] ?? (result.payload?.status === 0 ? t('app.sales.offlinePay') : result.payload?.message) ?? t('app.common.errorBody'));
  };

  return (
    <UbScreen
      testID="screen-bill-pay"
      kind="pushed"
      title={t('app.party.entry.got')}
      sub={shown ? `${shown.number} · ${billWho(shown, t)}` : undefined}
      back={{ label: t('app.entry.close'), onPress: nav.pop, close: true, testID: 'entry-close' }}
    >
      <AmountEntryForm
        tone="get"
        initialAmount={shown ? String(Number(shown.amountDue)) : ''}
        afterLine={(amount) => (shown ? t('app.sales.leftAfter', { amount: rupees(String(Math.max(0, Number(shown.amountDue) - Number(amount)).toFixed(2))) }) : undefined)}
        error={error}
        saving={saving}
        onAmountChange={() => setError(null)}
        onSave={(e) => void save(e)}
      />
    </UbScreen>
  );
}
