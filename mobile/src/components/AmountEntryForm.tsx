import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { UbButton, UbChips, UbField, UbText } from '../design-system';
import { useTranslation } from '../i18n/useTranslation';
import { useColours } from '../theme';
import { todayIst } from '../utils/dates';
import { shortDate } from '../features/moneybook/view-model/moneybookDisplay';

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

export const yesterdayOf = (iso: string): string => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * The body of every "write one amount" screen — Money Book's You gave / You
 * got and a party's khata alike: the big amount in the side's colour, what
 * the balance will be after it, an optional note, today or yesterday, Save in
 * the side's colour, and the number pad (v2 item 21) so the amount never
 * needs the phone's keyboard. The screen owns what Save does.
 */
export function AmountEntryForm({
  tone,
  initialAmount,
  initialNote,
  initialDate,
  afterLine,
  error,
  saving,
  onAmountChange,
  onSave,
}: Readonly<{
  tone: 'give' | 'get';
  /** Typed in already — what a bill still owes, say; the merchant changes it for part of it. */
  initialAmount?: string;
  /** Changing an entry: its note and day as they were. A day older than yesterday is kept, with neither chip lit. */
  initialNote?: string;
  initialDate?: string;
  afterLine?: (amount: string) => string | undefined;
  error: string | null;
  saving: boolean;
  /** Called with the amount as it now reads, so a screen can ask the server about it. */
  onAmountChange?: (amount: string) => void;
  onSave: (entry: { amount: string; note: string; entryDate: string }) => void;
}>): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const [amount, setAmount] = useState(initialAmount ?? '');
  const [note, setNote] = useState(initialNote ?? '');
  const today = useMemo(() => todayIst(), []);
  const [day, setDay] = useState<'today' | 'yesterday' | ''>(
    !initialDate || initialDate === today ? 'today' : initialDate === yesterdayOf(today) ? 'yesterday' : ''
  );
  const [own, setOwn] = useState<string | null>(null);
  const shownError = own ?? error;
  const after = Number(amount) > 0 ? afterLine?.(amount) : undefined;

  const save = () => {
    if (!(Number(amount) > 0)) {
      setOwn(t('app.entry.enterAmount'));
      return;
    }
    onSave({ amount: Number(amount).toFixed(2), note: note.trim(), entryDate: day === 'today' ? today : day === 'yesterday' ? yesterdayOf(today) : initialDate ?? today });
  };

  return (
    <>
      <View style={styles.main}>
        <View style={styles.amount}>
          <UbText variant="fieldLabel" tone="muted">
            {t('app.entry.amount')}
          </UbText>
          <UbText testID="entry-amount" variant="amountBig" tone={tone} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.4}>
            {`₹${amount || '0'}`}
          </UbText>
          {shownError ? (
            <UbText variant="caption" tone="give" accessibilityLiveRegion="polite" testID="entry-error">
              {shownError}
            </UbText>
          ) : after ? (
            <UbText variant="caption" tone="muted" testID="entry-after">
              {after}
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
            selected={day as 'today' | 'yesterday'}
            onSelect={setDay}
          />
        </View>
      </View>
      <View style={[styles.footer, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
        <UbButton testID="entry-save" variant={tone} fullWidth busy={saving} onPress={save}>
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
              setOwn(null);
              const next = typeKey(amount, key);
              onAmountChange?.(next);
              setAmount(next);
            }}
            style={({ pressed }) => [styles.key, { backgroundColor: pressed ? colours.line : colours.fill }]}
          >
            <UbText variant="screenTitle" weight="semibold" style={styles.keyText}>
              {key}
            </UbText>
          </Pressable>
        ))}
      </View>
    </>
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
