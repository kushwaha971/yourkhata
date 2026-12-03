import { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';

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
      <UbIcon name="plus" size={22} strokeWidth={2.4} color={BRAND.white} />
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
    height: 56,
    paddingLeft: 16,
    paddingRight: 20,
    borderRadius: 28,
    backgroundColor: BRAND.teal,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    elevation: 6,
    shadowColor: BRAND.teal,
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
  },
  pressed: { transform: [{ scale: 0.98 }] },
});

export const UbFab = memo(UbFabBase);
