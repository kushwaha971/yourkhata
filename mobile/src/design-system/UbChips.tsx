import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { BRAND, radius, useColours } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's filter chips: 34 tall, fully rounded, in a row that scrolls
 * sideways. The current one is teal with white text; the rest are white with
 * a grey edge.
 */
export interface UbChip<T extends string> {
  readonly value: T;
  readonly label: string;
}

function UbChipsBase<T extends string>({
  chips,
  selected,
  onSelect,
  testID,
}: Readonly<{ chips: readonly UbChip<T>[]; /** One value, or several for a pick-many row (tags). */ selected: T | readonly T[]; onSelect: (value: T) => void; testID?: string }>) {
  const colours = useColours();
  return (
    <ScrollView testID={testID} horizontal showsHorizontalScrollIndicator={false} style={styles.strip} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
      {chips.map((chip) => {
        const on = Array.isArray(selected) ? selected.includes(chip.value) : chip.value === selected;
        return (
          <Pressable
            key={chip.value}
            testID={testID && `${testID}-${chip.value}`}
            accessibilityRole={Array.isArray(selected) ? 'checkbox' : 'radio'}
            accessibilityState={Array.isArray(selected) ? { checked: on } : { selected: on }}
            onPress={() => onSelect(chip.value)}
            style={[styles.chip, { backgroundColor: on ? BRAND.teal : colours.fill }]}
          >
            {on ? <UbIcon name="check" size={16} color="#ffffff" strokeWidth={2.6} /> : null}
            <UbText variant="chip" tone={on ? 'white' : 'ink'} numberOfLines={1}>
              {chip.label}
            </UbText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Never stretch: in a page whose content grows (flexGrow 1), a horizontal ScrollView took
  // the spare height and left wide gaps between chip rows on a short phone (emulator, 5 Dec).
  strip: { flexGrow: 0, flexShrink: 0 },
  row: { gap: 8 },
  // Components v2 (item 29): soft pills; the chosen one solid teal with a tick.
  chip: { height: 40, paddingHorizontal: 16, borderRadius: radius.chip, flexDirection: 'row', alignItems: 'center', gap: 6 },
});

export const UbChips = memo(UbChipsBase) as typeof UbChipsBase;
