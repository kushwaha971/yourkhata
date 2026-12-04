import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { radius, toneBg, toneInk, useColours, type Tone } from '../theme';

import { UbIcon, type IconName } from './UbIcon';
import { UbText } from './UbText';

/**
 * A notice strip, Components v2 (item 23): a fact on the screen itself
 * (offline, a limit near, how sending works) in a rounded grey card, its icon
 * in a circle of the tone's tint, the words in ink, and — when there is one —
 * the fix as a teal word on the right ("Try again"). `title` is optional
 * bold first words.
 */
function UbStatusBannerBase({
  tone = 'teal',
  title,
  description,
  icon = 'info',
  action,
  testID,
}: Readonly<{ tone?: Tone; title?: string; description?: string; icon?: IconName; action?: { label: string; onPress: () => void; testID?: string }; testID?: string }>) {
  const colours = useColours();
  const ink = toneInk(colours, tone);
  return (
    <View testID={testID} accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.note, { backgroundColor: colours.fill }]}>
      <View style={[styles.icon, { backgroundColor: toneBg(colours, tone) }]}>
        <UbIcon name={icon} size={18} color={ink} />
      </View>
      <View style={styles.text}>
        {title ? (
          <UbText variant="rowTitle">{title}</UbText>
        ) : null}
        {description ? <UbText variant="caption">{description}</UbText> : null}
      </View>
      {action ? (
        <Pressable testID={action.testID} accessibilityRole="button" onPress={action.onPress} hitSlop={12} style={styles.action}>
          <UbText variant="action" tone="teal">
            {action.label}
          </UbText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: radius.note, paddingVertical: 10, paddingLeft: 10, paddingRight: 14 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0, gap: 2 },
  action: { minHeight: 40, justifyContent: 'center' },
});

export const UbStatusBanner = memo(UbStatusBannerBase);
