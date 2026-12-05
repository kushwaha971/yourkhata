import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * Tabs inside a screen, Components v2 (item 6): a white pill holding the
 * choices; the chosen one is a filled teal pill with white words.
 */
export interface UbPillTab<T extends string> {
  readonly value: T;
  readonly label: string;
}

function UbPillTabsBase<T extends string>({ tabs, value, onChange, testID }: Readonly<{ tabs: readonly UbPillTab<T>[]; value: T; onChange: (next: T) => void; testID?: string }>) {
  const colours = useColours();
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: colours.surface }]}>
      {tabs.map((tab) => {
        const on = tab.value === value;
        return (
          <Pressable
            key={tab.value}
            testID={testID && `${testID}-${tab.value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(tab.value)}
            style={[styles.tab, on && { backgroundColor: BRAND.teal }]}
          >
            {/* The tab's whole width: Devanagari sized to itself is drawn narrower than it is. */}
            <UbText variant="chip" weight={on ? 'bold' : 'semibold'} align="center" numberOfLines={1} style={[styles.label, { color: on ? BRAND.white : colours.ink2 }]}>
              {tab.label}
            </UbText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 6, padding: 6, borderRadius: 28 },
  tab: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  label: { alignSelf: 'stretch' },
});

export const UbPillTabs = memo(UbPillTabsBase) as typeof UbPillTabsBase;
