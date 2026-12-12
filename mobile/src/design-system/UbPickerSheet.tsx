import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND, useColours } from '../theme';

import { UbActionSheet } from './UbActionSheet';
import { UbIcon } from './UbIcon';
import { UbSearchInput } from './UbSearchInput';
import { UbText } from './UbText';

export interface UbPickerOption {
  readonly value: string;
  readonly label: string;
  /** More words a search may match (a state's other-language name, its code). */
  readonly search?: string;
}

/** A long list gets a search box; four or five choices do not need one. */
const SEARCH_ABOVE = 8;

/**
 * Pick one from a list, the standard way (owner, 12 Dec 2026: the State
 * sheet was "not as per standard" and had no search): a search box over a
 * long list, plain 52 pt rows divided by hairlines, the chosen one in teal
 * with a tick at its end, and "No match" when the search finds nothing.
 * Search matches anywhere in the label, case and spaces ignored.
 */
function UbPickerSheetBase({
  open,
  onClose,
  title,
  closeLabel,
  searchPlaceholder,
  emptyLabel,
  options,
  value,
  onPick,
  testID,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  searchPlaceholder: string;
  emptyLabel: string;
  options: readonly UbPickerOption[];
  value: string;
  onPick: (value: string) => void;
  testID: string;
}>) {
  const colours = useColours();
  const [find, setFind] = useState('');
  useEffect(() => {
    if (!open) setFind('');
  }, [open]);
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase().replace(/\s+/g, ' ');
    return q ? options.filter((o) => `${o.label} ${o.search ?? ''}`.toLowerCase().includes(q)) : options;
  }, [find, options]);

  return (
    <UbActionSheet open={open} onClose={onClose} title={title} closeLabel={closeLabel}>
      {options.length > SEARCH_ABOVE ? (
        <UbSearchInput testID={`${testID}-search`} value={find} onChange={setFind} placeholder={searchPlaceholder} clearLabel={closeLabel} />
      ) : null}
      <View testID={`${testID}-list`}>
        {shown.map((o, i) => {
          const on = o.value === value;
          return (
            <Pressable
              key={o.value}
              testID={`${testID}-${o.value}`}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={o.label}
              onPress={() => onPick(o.value)}
              style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colours.line }, pressed && { backgroundColor: colours.fill }]}
            >
              <UbText variant={on ? 'rowTitle' : 'input'} tone={on ? 'teal' : 'ink'} style={styles.label}>
                {o.label}
              </UbText>
              {on ? <UbIcon name="check" size={22} strokeWidth={2.6} color={BRAND.teal} /> : null}
            </Pressable>
          );
        })}
        {!shown.length ? (
          <UbText testID={`${testID}-none`} variant="body" tone="muted" style={styles.none}>
            {emptyLabel}
          </UbText>
        ) : null}
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8 },
  label: { flex: 1 },
  none: { paddingVertical: 16, paddingHorizontal: 8 },
});

export const UbPickerSheet = memo(UbPickerSheetBase);
