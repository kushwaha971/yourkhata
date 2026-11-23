import { memo } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, space, useColours, type ColourName } from '../theme';

import { UbText } from './UbText';

/** The web's `UbStatusBanner`: a tinted panel with a title and an optional line. */
export type UbBannerTone = 'warning' | 'offline' | 'error' | 'info';

const TONE: Readonly<Record<UbBannerTone, { bg: ColourName; border: ColourName }>> = {
  warning: { bg: 'warningDim', border: 'warning' },
  offline: { bg: 'surfaceSunken', border: 'borderStrong' },
  error: { bg: 'errorDim', border: 'error' },
  info: { bg: 'infoDim', border: 'info' },
};

function UbStatusBannerBase({
  tone,
  title,
  description,
  testID,
}: Readonly<{ tone: UbBannerTone; title: string; description?: string; testID?: string }>) {
  const colours = useColours();
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.panel, { backgroundColor: colours[TONE[tone].bg], borderColor: colours[TONE[tone].border] }]}
    >
      <UbText variant="button">{title}</UbText>
      {description ? (
        <UbText variant="bodySm" tone="secondary">
          {description}
        </UbText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[1], padding: space[4], borderRadius: radius.md, borderWidth: 1 },
});

export const UbStatusBanner = memo(UbStatusBannerBase);
