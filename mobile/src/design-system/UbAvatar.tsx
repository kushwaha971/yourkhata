import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { initialsOf } from '../utils/text';
import { toneBg, toneInk, useColours, type Tone } from '../theme';

import { UbText } from './UbText';

/**
 * The canvas's avatar: a 44 pt disc in the row's tone (green for To get, red
 * for To give, teal otherwise) with two initials in 15 pt bold. Decorative to
 * a screen reader; the row carries the name.
 */
function UbAvatarBase({ name, tone = 'teal' }: Readonly<{ name: string; tone?: Tone }>) {
  const colours = useColours();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.disc, { backgroundColor: toneBg(colours, tone) }]}
    >
      <UbText variant="rowTitle" weight="bold" style={{ color: toneInk(colours, tone) }}>
        {initialsOf(name).toUpperCase()}
      </UbText>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});

export const UbAvatar = memo(UbAvatarBase);
