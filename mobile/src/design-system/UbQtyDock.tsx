import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND } from '../theme';

import { UbGradient } from './UbGradient';

import { UbText } from './UbText';

/**
 * Quantity and add, v2 item 5 (owner, 5 Dec: teal, not black): a teal dock
 * at the bottom of the bill — − qty + with 44 pt taps inside a white ring,
 * and the saffron main action beside it.
 */
function UbQtyDockBase({
  qty,
  onLess,
  onMore,
  action,
  lessLabel,
  moreLabel,
  testID,
}: Readonly<{
  qty: string;
  onLess: () => void;
  onMore: () => void;
  action: { label: string; onPress: () => void; testID?: string; disabled?: boolean };
  lessLabel: string;
  moreLabel: string;
  testID?: string;
}>) {
  return (
    <View testID={testID} style={[styles.dock, { backgroundColor: BRAND.teal }]}>
      <UbGradient circles={false} />
      <View style={styles.step}>
        <Pressable testID={testID && `${testID}-less`} accessibilityRole="button" accessibilityLabel={lessLabel} hitSlop={4} onPress={onLess} style={styles.tap}>
          <UbText variant="sectionHead" tone="white">
            −
          </UbText>
        </Pressable>
        <UbText testID={testID && `${testID}-qty`} variant="sectionHead" tone="white" tabular align="center" style={styles.qty} accessibilityLiveRegion="polite">
          {qty}
        </UbText>
        <Pressable testID={testID && `${testID}-more`} accessibilityRole="button" accessibilityLabel={moreLabel} hitSlop={4} onPress={onMore} style={styles.tap}>
          <UbText variant="sectionHead" tone="white">
            +
          </UbText>
        </Pressable>
      </View>
      <Pressable
        testID={action.testID}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!action.disabled }}
        disabled={action.disabled}
        onPress={action.onPress}
        style={({ pressed }) => [styles.btn, (pressed || action.disabled) && styles.pressed]}
      >
        <UbText variant="button" tone="onSaffron" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {action.label}
        </UbText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { borderRadius: 32, padding: 8, overflow: 'hidden', flexDirection: 'row', gap: 10, alignItems: 'center' },
  step: { height: 52, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.7)', borderRadius: 26, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  tap: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  qty: { minWidth: 34 },
  btn: { flex: 1, minWidth: 0, height: 52, borderRadius: 26, backgroundColor: BRAND.saffron, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  pressed: { opacity: 0.85 },
});

export const UbQtyDock = memo(UbQtyDockBase);
