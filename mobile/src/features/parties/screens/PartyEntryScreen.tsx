import { useState } from 'react';

import { AmountEntryForm } from '../../../components/AmountEntryForm';
import { UbScreen } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { createLine, selectParties } from '../redux/partiesSlice';
import type { PartyEntryKind } from '../types';

/**
 * You gave / Got money on a party's khata — the web's khata drawer (LED-01):
 * the shared amount form, posted as a debit or a cash credit. The server's
 * credit limit is the SERVER's to apply: a refusal comes back and is shown
 * under the amount, in its own words.
 */
export function PartyEntryScreen({ id, kind }: Readonly<{ id: string; kind: PartyEntryKind }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { party } = useAppSelector(selectParties);
  const name = party?.id === id ? party.name : '';
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (entry: { amount: string; note: string; entryDate: string }): Promise<void> => {
    setSaving(true);
    const result = await dispatch(createLine({ partyId: id, kind, ...entry }));
    setSaving(false);
    if (createLine.fulfilled.match(result)) {
      dispatch(snackbarShown({ message: t('app.party.entry.saved', { amount: rupees(result.payload.amount), name }) }));
      nav.pop();
      return;
    }
    const fields = result.payload?.details as Record<string, string[]> | undefined;
    setError(fields?.amount?.[0] ?? (result.payload?.status === 0 ? t('common.network.offline') : result.payload?.message) ?? t('app.common.errorBody'));
  };

  return (
    <UbScreen
      testID="screen-party-entry"
      kind="pushed"
      title={t(kind === 'gave' ? 'app.party.entry.gave' : 'app.party.entry.got')}
      sub={name}
      back={{ label: t('app.entry.close'), onPress: nav.pop, close: true, testID: 'entry-close' }}
    >
      <AmountEntryForm tone={kind === 'gave' ? 'give' : 'get'} error={error} saving={saving} onAmountChange={() => setError(null)} onSave={(e) => void save(e)} />
    </UbScreen>
  );
}
