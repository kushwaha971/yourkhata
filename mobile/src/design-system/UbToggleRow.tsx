import { memo } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { BRAND, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * A switch row, Components v2 (item 8): a 56 pt grey pill, a 15/600 label
 * with an optional 12 pt hint, and the switch at the end. The whole row
 * toggles, not only the knob.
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
      style={[styles.box, { backgroundColor: colours.fill }]}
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
  // Components v2 (item 8): a 56 pt pill row; the whole row toggles.
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderRadius: 28, paddingLeft: 20, paddingRight: 10 },
  text: { flex: 1 },
});

export const UbToggleRow = memo(UbToggleRowBase);
