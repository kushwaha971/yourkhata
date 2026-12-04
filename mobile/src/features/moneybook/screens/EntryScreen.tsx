import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { UbButton, UbChips, UbField, UbScreen, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { useMoneyBookNav } from '../navigation';
import { selectMoneyBook } from '../redux/moneybookSlice';
import { createEntry } from '../redux/moneybookThunks';
import type { EntryKind } from '../types';
import { balanceAfter, rupees, shortDate, sideOf } from '../view-model/moneybookDisplay';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫'] as const;
/** The largest single entry the server accepts; more is a typo of extra zeros. */
const MAX_RUPEES = 10_000_000;

/** Typing on the pad: one decimal point, two places after it, no leading zeros, nothing past the cap. */
export const typeKey = (current: string, key: string): string => {
  if (key === '⌫') return current.slice(0, -1);
  if (key === '.') return current.includes('.') ? current : `${current || '0'}.`;
  const [whole, paise] = current.split('.');
  if (paise !== undefined && paise.length >= 2) return current;
  const next = current === '0' ? key : current + key;
  return Number(next) > MAX_RUPEES || (paise === undefined && (whole ?? '').length >= 8) ? current : next;
};

const yesterdayOf = (iso: string): string => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * You gave / You got, as the canvas draws it (Money Book screen 7): the big
 * amount in red or green, what the balance will be after it, an optional
 * note, the day, Save in the side's colour, and the canvas's own number pad —
 * so the amount never needs the phone's keyboard.
 */
export function EntryScreen({ personId, kind }: Readonly<{ personId: string; kind: EntryKind }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useMoneyBookNav();
  const { person } = useAppSelector(selectMoneyBook);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const today = useMemo(() => todayIst(), []);
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const name = person?.id === personId ? person.name : '';
  const after = person && Number(amount) > 0 ? balanceAfter(person.balance, kind, amount) : null;
  const afterLine = after === null ? undefined : sideOf(after) === 'get' ? t('app.entry.afterGet', { amount: rupees(after) }) : sideOf(after) === 'give' ? t('app.entry.afterGive', { amount: rupees(after) }) : t('app.entry.afterSettled');
  const tone = kind === 'gave' ? 'give' : 'get';

  const save = async (): Promise<void> => {
    if (!(Number(amount) > 0)) {
      setError(t('app.entry.enterAmount'));
      return;
    }
    setSaving(true);
    const entryDate = day === 'today' ? today : yesterdayOf(today);
    const result = await dispatch(createEntry({ personId, kind, amount: Number(amount).toFixed(2), note: note.trim(), entryDate }));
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
      <View style={styles.main}>
        <View style={styles.amount}>
          <UbText variant="fieldLabel" tone="muted">
            {t('app.entry.amount')}
          </UbText>
          <UbText testID="entry-amount" variant="amountBig" tone={tone} tabular>
            {`₹${amount || '0'}`}
          </UbText>
          {error ? (
            <UbText variant="caption" tone="give" accessibilityLiveRegion="polite" testID="entry-error">
              {error}
            </UbText>
          ) : afterLine ? (
            <UbText variant="caption" tone="muted" testID="entry-after">
              {afterLine}
            </UbText>
          ) : null}
        </View>
        <UbField testID="entry-note" label={t('app.entry.note')} placeholder={t('app.entry.notePh')} value={note} onChangeText={setNote} maxLength={120} />
        <View style={styles.dateRow}>
          <UbText variant="fieldLabel" tone="ink2">
            {t('app.entry.date')}
          </UbText>
          <UbChips
            chips={[
              { value: 'today', label: t('app.entry.today', { date: shortDate(today, today) }) },
              { value: 'yesterday', label: t('app.entry.yesterday', { date: shortDate(yesterdayOf(today), today) }) },
            ]}
            selected={day}
            onSelect={setDay}
          />
        </View>
      </View>
      <View style={[styles.footer, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
        <UbButton testID="entry-save" variant={tone} fullWidth busy={saving} onPress={() => void save()}>
          {t('app.entry.save')}
        </UbButton>
      </View>
      <View style={[styles.keys, { backgroundColor: colours.surface }]}>
        {KEYS.map((key) => (
          <Pressable
            key={key}
            testID={`key-${key === '⌫' ? 'del' : key === '.' ? 'dot' : key}`}
            accessibilityRole="button"
            accessibilityLabel={key === '⌫' ? t('app.entry.delete') : key}
            onPress={() => {
              setError(null);
              setAmount((a) => typeKey(a, key));
            }}
            style={({ pressed }) => [styles.key, { backgroundColor: pressed ? colours.line : colours.fill }]}
          >
            <UbText variant="screenTitle" weight="semibold" style={styles.keyText}>
              {key}
            </UbText>
          </Pressable>
        ))}
      </View>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  main: { flex: 1, paddingHorizontal: 16, gap: 14 },
  amount: { alignItems: 'center', gap: 6, paddingTop: 24, paddingBottom: 8 },
  dateRow: { gap: 6 },
  footer: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
  // Components v2 (item 21): separate rounded tiles with gaps, so a thumb lands on one key.
  keys: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 28, gap: 8 },
  key: { width: '31.6%', height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontSize: 22 },
});
