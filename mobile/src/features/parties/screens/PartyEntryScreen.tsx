import { useRef, useState } from 'react';

import { AmountEntryForm } from '../../../components/AmountEntryForm';
import { UbScreen } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { newKey } from '../../sales/api/salesService';
import { createLine, selectParties } from '../redux/partiesSlice';

/**
 * Got money on a party's Shop khata — the web's khata payment: the shared
 * amount form, posted as a cash receipt the server applies to the party's
 * oldest open bills. A refusal comes back and is shown under the amount, in
 * the server's own words.
 */
export function PartyEntryScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { party } = useAppSelector(selectParties);
  const name = party?.id === id ? party.name : '';
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // One key per receipt, reused if the answer is lost and Save is tapped again.
  const key = useRef(newKey());

  const save = async (entry: { amount: string; note: string; entryDate: string }): Promise<void> => {
    setSaving(true);
    const result = await dispatch(createLine({ partyId: id, ...entry, key: key.current }));
    setSaving(false);
    if (createLine.fulfilled.match(result)) {
      dispatch(snackbarShown({ message: t('app.party.entry.saved', { amount: rupees(result.payload.amount), name }) }));
      nav.pop();
      return;
    }
    const fields = result.payload?.details as Record<string, string[]> | undefined;
    setError(fields?.amount?.[0] ?? (result.payload?.status === 0 ? t('app.sales.offlinePay') : result.payload?.message) ?? t('app.common.errorBody'));
  };

  return (
    <UbScreen
      testID="screen-party-entry"
      kind="pushed"
      title={t('app.party.entry.got')}
      sub={name}
      back={{ label: t('app.entry.close'), onPress: nav.pop, close: true, testID: 'entry-close' }}
    >
      <AmountEntryForm tone="get" error={error} saving={saving} onAmountChange={() => setError(null)} onSave={(e) => void save(e)} />
    </UbScreen>
  );
}
