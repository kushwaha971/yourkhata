import { useRef, useState } from 'react';

import { AmountEntryForm } from '../../../components/AmountEntryForm';
import { UbScreen } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useMoneyBookNav } from '../navigation';
import { selectMoneyBook } from '../redux/moneybookSlice';
import { newEntryKey } from '../api/moneybookService';
import { changeEntry, createEntry, fetchPersonBook } from '../redux/moneybookThunks';
import type { Entry, EntryKind } from '../types';
import { balanceAfter, balanceWords, rupees, sideOf } from '../view-model/moneybookDisplay';

export { typeKey } from '../../../components/AmountEntryForm';

/**
 * You gave / You got, as the canvas draws it (Money Book screen 7): the
 * shared amount form (the big amount, what the balance will be after it, a
 * note, the day, Save, the number pad) on this person's book.
 */
export function EntryScreen({ personId, kind, replace }: Readonly<{ personId: string; kind: EntryKind; replace?: Entry }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useMoneyBookNav();
  const { person } = useAppSelector(selectMoneyBook);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const name = person?.id === personId ? person.name : '';
  // One key per change, kept across a retry, so a dropped answer cannot change it twice.
  const changeKey = useRef(newEntryKey());

  const afterLine = (amount: string): string | undefined => {
    if (!person) return undefined;
    // Changing: the old entry comes off first (the website's correctionAfter), then the new amount goes on.
    const base = replace ? balanceAfter(person.balance, replace.kind === 'gave' ? 'got' : 'gave', replace.amount) : person.balance;
    const after = balanceAfter(base, kind, amount);
    const side = sideOf(after);
    return side === 'get' ? t('app.entry.afterGet', { amount: rupees(after) }) : side === 'give' ? t('app.entry.afterGive', { amount: rupees(after) }) : t('app.entry.afterSettled');
  };

  const save = async (entry: { amount: string; note: string; entryDate: string }): Promise<void> => {
    setSaving(true);
    if (replace) {
      const changed = await dispatch(changeEntry({ entryId: replace.id, kind, ...entry, key: changeKey.current }));
      setSaving(false);
      if (changeEntry.fulfilled.match(changed)) {
        // Every "balance after" below it moved: the person's page reads the book again.
        void dispatch(fetchPersonBook(personId));
        dispatch(snackbarShown({ message: t('moneybook.entry.changed', { balance: balanceWords(changed.payload.balance, t) }) }));
        nav.pop();
      } else {
        const fields = changed.payload?.details as Record<string, string[]> | undefined;
        setError(fields?.amount?.[0] ?? changed.payload?.message ?? t('moneybook.entry.error'));
      }
      return;
    }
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
      title={replace ? t('moneybook.entry.changeTitle') : kind === 'gave' ? t('app.entry.gave') : t('app.entry.got')}
      sub={kind === 'gave' ? t('app.entry.to', { name }) : t('app.entry.from', { name })}
      back={{ label: t('app.entry.close'), onPress: nav.pop, close: true, testID: 'entry-close' }}
    >
      <AmountEntryForm tone={kind === 'gave' ? 'give' : 'get'} initialAmount={replace ? String(Number(replace.amount)) : undefined} initialNote={replace?.note} initialDate={replace?.entryDate} afterLine={afterLine} error={error} saving={saving} onAmountChange={() => setError(null)} onSave={(e) => void save(e)} />
    </UbScreen>
  );
}
