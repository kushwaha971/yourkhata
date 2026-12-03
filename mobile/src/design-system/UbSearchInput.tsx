import { memo } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useFont } from '../i18n/useFont';
import { radius, TYPE, useColours } from '../theme';

import { UbIcon } from './UbIcon';

/**
 * The canvas's search box: 46 tall, 12 corners, a grey fill with no edge, a
 * magnifier at the start, and a clear × once there is text.
 */
function UbSearchInputBase({
  value,
  onChange,
  placeholder,
  clearLabel,
  testID,
}: Readonly<{ value: string; onChange: (next: string) => void; placeholder: string; clearLabel: string; testID?: string }>) {
  const colours = useColours();
  const { font } = useFont();
  return (
    <View style={[styles.box, { backgroundColor: colours.fill }]}>
      <UbIcon name="search" size={20} color={colours.muted} />
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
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
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 46, borderRadius: radius.search, paddingHorizontal: 14 },
  input: { flex: 1, fontSize: TYPE.body.fontSize, paddingVertical: 0 },
});

export const UbSearchInput = memo(UbSearchInputBase);
