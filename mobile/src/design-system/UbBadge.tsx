import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { toneBg, toneInk, useColours, type Tone } from '../theme';

import { UbText } from './UbText';

/**
 * The canvas's row badge: a 26 pt pill, 10 pt each side, 12 pt bold words in
 * the tone's ink on the tone's tint ("Current", "Invitation", "Suspended").
 */
function UbBadgeBase({ label, tone = 'muted', testID }: Readonly<{ label: string; tone?: Tone; testID?: string }>) {
  const colours = useColours();
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: toneBg(colours, tone) }]}>
      <UbText variant="badge" numberOfLines={1} style={{ color: toneInk(colours, tone) }}>
        {label}
      </UbText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { height: 26, paddingHorizontal: 10, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
});

export const UbBadge = memo(UbBadgeBase);
