import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, useColours } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * A choose-one field, Components v2 (item 19): the text field's grey pill
 * with a round chevron at the end, so it reads as "tap to pick". Tapping it
 * opens a sheet the caller owns.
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
  const edge = error ? { borderColor: colours.give, backgroundColor: colours.surface } : { borderColor: 'transparent', backgroundColor: colours.fill };
  return (
    <View style={styles.wrap}>
      <UbText variant="fieldLabel" tone="ink2" style={styles.inset}>
        {label}
      </UbText>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ?? placeholder ?? ''}`}
        onPress={onPress}
        style={[styles.box, edge]}
      >
        <UbText variant="inputValue" tone={value ? 'ink' : 'muted'} style={styles.value} numberOfLines={1}>
          {value ?? placeholder ?? ''}
        </UbText>
        <View style={[styles.chev, { backgroundColor: colours.surface }]}>
          <UbIcon name="down" size={18} color={colours.ink} />
        </View>
      </Pressable>
      {error ? (
        <UbText variant="caption" tone="give" accessibilityLiveRegion="polite" style={styles.inset} testID={testID && `${testID}-error`}>
          {error}
        </UbText>
      ) : hint ? (
        <UbText variant="caption" tone="muted" style={styles.inset}>
          {hint}
        </UbText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  box: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, borderRadius: radius.field, borderWidth: 2, paddingLeft: 18, paddingRight: 8 },
  value: { flex: 1 },
  chev: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  inset: { paddingHorizontal: 16 },
});

export const UbSelectField = memo(UbSelectFieldBase);
