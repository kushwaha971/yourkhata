import { memo } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { BRAND, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The canvas's switch field (Sign in and setup, screen 13): a 52-tall white
 * box with 14 corners and a 1 pt line, a 15/600 label with an optional 12 pt
 * hint, and the switch at the end. The whole row toggles, not only the knob.
 */
function UbToggleRowBase({
  label,
  hint,
  value,
  onChange,
  testID,
}: Readonly<{ label: string; hint?: string; value: boolean; onChange: (next: boolean) => void; testID?: string }>) {
  const colours = useColours();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={[styles.box, { backgroundColor: colours.surface, borderColor: colours.line }]}
    >
      <View style={styles.text}>
        <UbText variant="rowTitle">
          {label}
        </UbText>
        {hint ? (
          <UbText variant="small" tone="muted">
            {hint}
          </UbText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        importantForAccessibility="no-hide-descendants"
        trackColor={{ false: colours.strong, true: BRAND.teal }}
        thumbColor="#ffffff"
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14 },
  text: { flex: 1 },
});

export const UbToggleRow = memo(UbToggleRowBase);
