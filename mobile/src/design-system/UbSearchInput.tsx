import { memo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useFont } from '../i18n/useFont';
import { BRAND, radius, TYPE, useColours } from '../theme';
import { fieldEdge } from './fieldEdge';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * Search, Components v2 (item 3): one 56 pt pill with a magnifier, a clear ×
 * once there is text, and — where the list has filters — a Filter button
 * inside it behind a divider, with a teal count of the filters that are on.
 * The filter opens the sheet the screen already owns; the chips row goes.
 */
function UbSearchInputBase({
  value,
  onChange,
  placeholder,
  clearLabel,
  filter,
  scan,
  testID,
}: Readonly<{
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  clearLabel: string;
  filter?: { label: string; count: number; onPress: () => void; testID?: string };
  /** ADR-065: a camera scan button inside the pill; the screen fills `value` from it. */
  scan?: { label: string; onPress: () => void; testID?: string };
  testID?: string;
}>) {
  const colours = useColours();
  const { font } = useFont();
  const [focused, setFocused] = useState(false);
  return (
    <View style={[styles.box, fieldEdge(colours, { focused })]}>
      <UbIcon name="search" size={22} color={colours.muted} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        numberOfLines={1}
        placeholderTextColor={colours.ph}
        selectionColor={colours.tealInk}
        returnKeyType="search"
        autoCorrect={false}
        maxFontSizeMultiplier={1.6}
        style={[styles.input, { color: colours.ink, fontFamily: font('regular') }]}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={clearLabel} hitSlop={12} onPress={() => onChange('')}>
          <UbIcon name="close" size={18} color={colours.muted} />
        </Pressable>
      ) : null}
      {scan ? (
        <Pressable testID={scan.testID} accessibilityRole="button" accessibilityLabel={scan.label} hitSlop={10} onPress={scan.onPress} style={styles.filter}>
          <UbIcon name="scan" size={24} color={colours.tealInk} />
        </Pressable>
      ) : null}
      {filter ? (
        <>
          <View style={[styles.divider, { backgroundColor: colours.strong }]} />
          <Pressable
            testID={filter.testID}
            accessibilityRole="button"
            accessibilityLabel={filter.count ? `${filter.label}: ${filter.count}` : filter.label}
            onPress={filter.onPress}
            style={styles.filter}
          >
            <UbIcon name="filter" size={22} color={colours.ink} />
            {filter.count ? (
              <View style={[styles.count, { backgroundColor: BRAND.teal, borderColor: colours.surface }]}>
                <UbText variant="badge" tone="white" tabular style={styles.countText}>
                  {String(filter.count)}
                </UbText>
              </View>
            ) : null}
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 56, borderRadius: radius.search, paddingLeft: 18, paddingRight: 8 },
  input: { flex: 1, minWidth: 0, fontSize: TYPE.input.fontSize, paddingVertical: 0 },
  divider: { width: 1, height: 26 },
  // The icon alone (owner, 5 Dec): the word made the placeholder wrap; the label is spoken, not drawn.
  filter: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', top: 4, right: 2, minWidth: 20, height: 20, borderRadius: 10, borderWidth: 2, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center' },
  countText: { fontSize: 11, lineHeight: 14 },
});

export const UbSearchInput = memo(UbSearchInputBase);
