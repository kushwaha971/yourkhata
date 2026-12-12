import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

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
      {/* Components v2 item 8 (owner, 12 Dec 2026: Android's own switch was not the design's):
          a 52×32 pill, teal when on, with a 26 pt white knob that sits 3 pt in from its end. */}
      <View
        testID={testID ? `${testID}-switch` : undefined}
        importantForAccessibility="no-hide-descendants"
        style={[styles.track, { backgroundColor: value ? BRAND.teal : colours.strong }]}
      >
        <View style={[styles.knob, value ? styles.knobOn : styles.knobOff]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Components v2 (item 8): a 56 pt pill row; the whole row toggles.
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderRadius: 28, paddingLeft: 20, paddingRight: 10 },
  text: { flex: 1 },
  track: { width: 52, height: 32, borderRadius: 16, justifyContent: 'center' },
  knob: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#ffffff',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  knobOn: { right: 3 },
  knobOff: { left: 3 },
});

export const UbToggleRow = memo(UbToggleRowBase);
