import { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { BRAND, radius, useColours } from '../theme';

import { UbText } from './UbText';

/**
 * A row's one action — the web's `ShopPartyRowActions` (`outlineNeutral`, `sm`):
 * Remind, Pay. A 32-high face with the 44-point touch area around it (R-DEC-32
 * gate 3), so it never makes the row taller and is still easy to hit.
 */
function UbRowActionBase({ label, onPress, busy, testID, accessibilityLabel }: Readonly<{ label: string; onPress: () => void; busy?: boolean; testID?: string; accessibilityLabel?: string }>) {
  const colours = useColours();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ busy: !!busy }}
      disabled={busy}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      onPress={onPress}
      style={({ pressed }) => [styles.face, { borderColor: colours.line, backgroundColor: pressed ? colours.fill : colours.surface }]}
    >
      {busy ? <ActivityIndicator size="small" color={BRAND.teal} /> : (
        <UbText variant="chip" tone="teal" numberOfLines={1}>
          {label}
        </UbText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  face: { height: 32, minWidth: 64, paddingHorizontal: 12, borderRadius: radius.chip, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});

export const UbRowAction = memo(UbRowActionBase);
