import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, useColours } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's select field (Sign in and setup, screen 13): the text field's
 * label and 52-tall box, the chosen value, and a down chevron at the end.
 * Tapping it opens a sheet the caller owns.
 */
function UbSelectFieldBase({
  label,
  value,
  placeholder,
  error,
  hint,
  onPress,
  testID,
}: Readonly<{ label: string; value?: string; placeholder?: string; error?: string; hint?: string; onPress: () => void; testID?: string }>) {
  const colours = useColours();
  const edge = error ? { borderWidth: 2, borderColor: colours.give } : { borderWidth: 1.5, borderColor: colours.strong };
  return (
    <View style={styles.wrap}>
      <UbText variant="fieldLabel" tone="ink2">
        {label}
      </UbText>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? placeholder ?? ''}`}
        onPress={onPress}
        style={[styles.box, edge, { backgroundColor: colours.surface }]}
      >
        <UbText variant="inputValue" tone={value ? 'ink' : 'muted'} style={styles.value} numberOfLines={1}>
          {value ?? placeholder ?? ''}
        </UbText>
        <UbIcon name="down" size={20} color={colours.muted} />
      </Pressable>
      {error ? (
        <UbText variant="caption" tone="give" accessibilityLiveRegion="polite" testID={testID && `${testID}-error`}>
          {error}
        </UbText>
      ) : hint ? (
        <UbText variant="caption" tone="muted">
          {hint}
        </UbText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, borderRadius: radius.field, paddingHorizontal: 14 },
  value: { flex: 1 },
});

export const UbSelectField = memo(UbSelectFieldBase);
