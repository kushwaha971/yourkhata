import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The day strip, v2 screen 22: the last few days as rounded tiles — the
 * weekday small over the date large — with the chosen day filled teal. The
 * tiles share the row's width rather than a fixed 56, so five fit a 320-wide
 * phone without running off it.
 */
export interface UbDay {
  readonly value: string;
  readonly top: string;
  readonly date: string;
  readonly label: string;
}

function UbDayStripBase({ days, value, onChange, testID }: Readonly<{ days: readonly UbDay[]; value: string; onChange: (day: string) => void; testID?: string }>) {
  const colours = useColours();
  return (
    <View accessibilityRole="tablist" style={styles.row}>
      {days.map((day) => {
        const on = day.value === value;
        return (
          <Pressable
            key={day.value}
            testID={testID && `${testID}-${day.value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={day.label}
            onPress={() => onChange(day.value)}
            style={({ pressed }) => [styles.day, { backgroundColor: on ? BRAND.teal : colours.surface }, pressed && styles.pressed]}
          >
            <UbText variant="caption" align="center" numberOfLines={1} style={{ color: on ? BRAND.white : colours.muted }}>
              {day.top}
            </UbText>
            <UbText variant="sectionHead" align="center" tabular style={{ color: on ? BRAND.white : colours.ink }}>
              {day.date}
            </UbText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  day: { flex: 1, maxWidth: 72, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  pressed: { opacity: 0.85 },
});

export const UbDayStrip = memo(UbDayStripBase);
