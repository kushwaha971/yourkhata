import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { toneBg, toneInk, useColours, type Tone } from '../theme';

import { UbText } from './UbText';

/**
 * A badge, Components v2 (item 22): a 28 pt pill with a small dot of the
 * tone's ink in front and 12 pt bold words, so the meaning holds for someone
 * who cannot tell red from green ("Current", "Invitation", "Suspended").
 */
function UbBadgeBase({ label, tone = 'muted', testID }: Readonly<{ label: string; tone?: Tone; testID?: string }>) {
  const colours = useColours();
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: toneBg(colours, tone) }]}>
      <View style={[styles.dot, { backgroundColor: toneInk(colours, tone) }]} />
      <UbText variant="badge" numberOfLines={1} style={{ color: toneInk(colours, tone) }}>
        {label}
      </UbText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { height: 28, paddingLeft: 10, paddingRight: 12, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});

export const UbBadge = memo(UbBadgeBase);
