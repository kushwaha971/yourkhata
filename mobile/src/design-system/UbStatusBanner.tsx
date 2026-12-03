import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, toneBg, toneInk, useColours, type Tone } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's note strip: a fact on the screen itself (offline, a limit near,
 * how sending works). 12 corners, a tinted fill, an info icon and 13 pt text
 * in the tone's ink. `title` is optional bold first words.
 */
function UbStatusBannerBase({ tone = 'teal', title, description, testID }: Readonly<{ tone?: Tone; title?: string; description?: string; testID?: string }>) {
  const colours = useColours();
  const ink = toneInk(colours, tone);
  return (
    <View testID={testID} accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.note, { backgroundColor: toneBg(colours, tone) }]}>
      <UbIcon name="info" size={18} color={ink} />
      <View style={styles.text}>
        {title ? (
          <UbText variant="sectionHead" style={{ color: ink }}>
            {title}
          </UbText>
        ) : null}
        {description ? (
          <UbText variant="caption" style={{ color: ink }}>
            {description}
          </UbText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: radius.note, paddingVertical: 12, paddingHorizontal: 14 },
  text: { flex: 1, gap: 2 },
});

export const UbStatusBanner = memo(UbStatusBannerBase);
