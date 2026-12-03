import { memo } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { BRAND, radius, useColours } from '../theme';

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
}: Readonly<{ chips: readonly UbChip<T>[]; selected: T; onSelect: (value: T) => void; testID?: string }>) {
  const colours = useColours();
  return (
    <ScrollView testID={testID} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} keyboardShouldPersistTaps="handled">
      {chips.map((chip) => {
        const on = chip.value === selected;
        return (
          <Pressable
            key={chip.value}
            testID={testID && `${testID}-${chip.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onSelect(chip.value)}
            style={[styles.chip, on ? { backgroundColor: BRAND.teal } : { backgroundColor: colours.surface, borderWidth: 1, borderColor: colours.strong }]}
          >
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
  row: { gap: 8 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: radius.chip, justifyContent: 'center' },
});

export const UbChips = memo(UbChipsBase) as typeof UbChipsBase;
