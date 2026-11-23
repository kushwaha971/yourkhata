import { memo, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { fontFamily, radius, space, TYPE, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The web's `UbSearchInput`: a 44 pt pill-cornered box with a trailing slot
 * (the Money Book puts "Filters" there) and a clear button once there is text.
 */
function UbSearchInputBase({
  value,
  onChange,
  placeholder,
  clearLabel,
  trailing,
  testID,
}: Readonly<{
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  clearLabel: string;
  trailing?: ReactNode;
  testID?: string;
}>) {
  const colours = useColours();
  return (
    <View style={[styles.box, { backgroundColor: colours.surfaceCard, borderColor: colours.borderSubtle }]}>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        placeholderTextColor={colours.textTertiary}
        selectionColor={colours.primary500}
        returnKeyType="search"
        autoCorrect={false}
        maxFontSizeMultiplier={1.6}
        style={[styles.input, { color: colours.textPrimary }]}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={clearLabel} hitSlop={10} onPress={() => onChange('')}>
          <UbText variant="body" tone="tertiary">
            ×
          </UbText>
        </Pressable>
      ) : null}
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    height: 44,
    borderWidth: 1,
    borderRadius: radius.lg,
    paddingHorizontal: space[3],
  },
  input: { flex: 1, fontFamily: fontFamily('regular'), fontSize: TYPE.body.fontSize, paddingVertical: 0 },
});

export const UbSearchInput = memo(UbSearchInputBase);
