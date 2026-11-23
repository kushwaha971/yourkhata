import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { initialsOf } from '../utils/text';
import { radius, useColours } from '../theme';

import { UbText } from './UbText';

/** The web's `UbAvatar`: initials on a sunken disc, 28 (sm) or 40 (md). Decorative to a screen reader. */
const SIZE = { sm: 28, md: 40 } as const;

function UbAvatarBase({ name, size = 'md' }: Readonly<{ name: string; size?: keyof typeof SIZE }>) {
  const colours = useColours();
  const side = SIZE[size];
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.disc, { width: side, height: side, backgroundColor: colours.surfaceSunken }]}
    >
      <UbText variant="label" tone="secondary">
        {initialsOf(name)}
      </UbText>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});

export const UbAvatar = memo(UbAvatarBase);
