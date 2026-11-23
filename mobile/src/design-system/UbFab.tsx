import { memo } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { radius, space, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * The web's `UbFab extended mobileOnly`: the page's one primary action,
 * floating bottom-right above the home indicator, with its label beside the
 * plus. The CTA fill, 48 pt tall, raised like the web's `shadow-3`.
 */
function UbFabBase({ label, onPress, testID }: Readonly<{ label: string; onPress: () => void; testID?: string }>) {
  const colours = useColours();
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.fab,
        { bottom: insets.bottom + space[4], backgroundColor: pressed ? colours.ctaPress : colours.cta },
      ]}
    >
      <UbText variant="title" tone="onCta" style={styles.plus}>
        +
      </UbText>
      <UbText variant="button" tone="onCta">
        {label}
      </UbText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: space[4],
    height: 48,
    paddingHorizontal: space[5],
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
  },
  plus: { lineHeight: 22 },
});

export const UbFab = memo(UbFabBase);
