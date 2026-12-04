import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's floating add button: teal, 56 tall, fully rounded, a white
 * plus and its label, 16 pt from the right and above the tab bar
 * (`aboveTabs`) or 28 pt above the bottom on a screen without tabs.
 */
function UbFabBase({ label, onPress, aboveTabs, testID }: Readonly<{ label: string; onPress: () => void; aboveTabs?: boolean; testID?: string }>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.fab, { bottom: aboveTabs ? 16 : 28 }, pressed && styles.pressed]}
    >
      <View style={styles.plus}>
        <UbIcon name="plus" size={24} strokeWidth={2.6} color={BRAND.teal} />
      </View>
      <UbText variant="button" tone="white">
        {label}
      </UbText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 16,
    // Components v2 (item 28): a white circle holding the plus, then the word.
    height: 60,
    paddingLeft: 8,
    paddingRight: 22,
    borderRadius: 30,
    backgroundColor: BRAND.teal,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    elevation: 6,
    shadowColor: BRAND.teal,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  plus: { width: 44, height: 44, borderRadius: 22, backgroundColor: BRAND.white, alignItems: 'center', justifyContent: 'center' },
  pressed: { transform: [{ scale: 0.98 }] },
});

export const UbFab = memo(UbFabBase);
