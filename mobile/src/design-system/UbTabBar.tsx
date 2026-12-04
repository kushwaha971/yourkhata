import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BRAND, useColours } from '../theme';

import { UbIcon, type IconName } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's bottom tabs: five equal columns on a white bar with a top
 * hairline, a 24 pt icon over an 11 pt label; the current tab is teal and
 * bold. Each app has its own five (Money Book: People, Reminders, Report,
 * Old dues, More). Labels may wrap to two short lines (Hindi "पुराना बकाया").
 */
export interface UbTab<T extends string> {
  readonly key: T;
  readonly label: string;
  readonly icon: IconName;
}

function UbTabBarBase<T extends string>({ tabs, current, onSelect }: Readonly<{ tabs: readonly UbTab<T>[]; current: T; onSelect: (key: T) => void }>) {
  const colours = useColours();
  const insets = useSafeAreaInsets();
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { backgroundColor: colours.surface, borderTopColor: colours.line, paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
      {tabs.map((tab) => {
        const on = tab.key === current;
        const ink = on ? BRAND.teal : colours.muted;
        return (
          <Pressable
            key={tab.key}
            testID={`tab-${tab.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={tab.label}
            onPress={() => onSelect(tab.key)}
            style={styles.tab}
          >
            <UbIcon name={tab.icon} size={24} color={ink} />
            <UbText
              variant={on ? 'tabActive' : 'tab'}
              align="center"
              // The column's whole width, not the text's own measure: sized to itself,
              // Devanagari came out narrower than it draws and shrank-to-fit then cut
              // "होम" to "हो" and "सामान" to "सामा" (Business tabs, emulator).
              style={[styles.label, { color: ink }]}
              // A word that does not fit shrinks a little rather than splitting ("Reminde / rs" on a 360 pt phone);
              // two words may still take two lines (Hindi "पुराना बकाया").
              numberOfLines={tab.label.includes(' ') ? 2 : 1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {tab.label}
            </UbText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8 },
  tab: { flex: 1, alignItems: 'center', gap: 4, paddingHorizontal: 2, minHeight: 44 },
  label: { alignSelf: 'stretch' },
});

export const UbTabBar = memo(UbTabBarBase) as typeof UbTabBarBase;
