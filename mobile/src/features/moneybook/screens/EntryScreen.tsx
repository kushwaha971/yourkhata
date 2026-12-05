import { useState } from 'react';

import { AmountEntryForm } from '../../../components/AmountEntryForm';
import { UbScreen } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useMoneyBookNav } from '../navigation';
import { selectMoneyBook } from '../redux/moneybookSlice';
import { createEntry } from '../redux/moneybookThunks';
import type { EntryKind } from '../types';
import { balanceAfter, rupees, sideOf } from '../view-model/moneybookDisplay';

export { typeKey } from '../../../components/AmountEntryForm';

/**
 * You gave / You got, as the canvas draws it (Money Book screen 7): the
 * shared amount form (the big amount, what the balance will be after it, a
 * note, the day, Save, the number pad) on this person's book.
 */
export function EntryScreen({ personId, kind }: Readonly<{ personId: string; kind: EntryKind }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useMoneyBookNav();
  const { person } = useAppSelector(selectMoneyBook);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const name = person?.id === personId ? person.name : '';

  const afterLine = (amount: string): string | undefined => {
    if (!person) return undefined;
    const after = balanceAfter(person.balance, kind, amount);
    const side = sideOf(after);
    return side === 'get' ? t('app.entry.afterGet', { amount: rupees(after) }) : side === 'give' ? t('app.entry.afterGive', { amount: rupees(after) }) : t('app.entry.afterSettled');
  };

  const save = async (entry: { amount: string; note: string; entryDate: string }): Promise<void> => {
    setSaving(true);
    const result = await dispatch(createEntry({ personId, kind, ...entry }));
    setSaving(false);
    if (createEntry.fulfilled.match(result)) {
      dispatch(snackbarShown({ message: t('app.entry.saved', { amount: rupees(result.payload.entry.amount), name }) }));
      nav.pop();
    } else {
      const fields = result.payload?.details as Record<string, string[]> | undefined;
      setError(fields?.amount?.[0] ?? result.payload?.message ?? t('app.common.errorBody'));
    }
  };

  return (
    <UbScreen
      testID="screen-entry"
      kind="pushed"
      title={kind === 'gave' ? t('app.entry.gave') : t('app.entry.got')}
      sub={kind === 'gave' ? t('app.entry.to', { name }) : t('app.entry.from', { name })}
      back={{ label: t('app.entry.close'), onPress: nav.pop, close: true, testID: 'entry-close' }}
    >
      <AmountEntryForm tone={kind === 'gave' ? 'give' : 'get'} afterLine={afterLine} error={error} saving={saving} onAmountChange={() => setError(null)} onSave={(e) => void save(e)} />
    </UbScreen>
  );
}
