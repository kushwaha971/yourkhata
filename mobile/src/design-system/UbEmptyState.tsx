import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { toneBg, toneInk, useColours, type Tone } from '../theme';

import { UbIcon, type IconName } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's empty state, centred in the screen: a 112 pt tinted disc with
 * a 52 pt icon, a 20 pt title, the 15 pt body, then the first thing to do as
 * the screen's saffron button. `tone` tints the disc: teal for "nothing yet",
 * muted for "nothing matched", red for "we failed" (announced as an alert).
 */
function UbEmptyStateBase({
  icon,
  tone = 'teal',
  title,
  description,
  action,
  alert,
  testID,
}: Readonly<{ icon: IconName; tone?: Tone; title: string; description?: string; action?: ReactNode; alert?: boolean; testID?: string }>) {
  const colours = useColours();
  return (
    <View testID={testID} accessibilityRole={alert ? 'alert' : undefined} style={styles.wrap}>
      <View style={[styles.disc, { backgroundColor: toneBg(colours, tone) }]}>
        <UbIcon name={icon} size={56} strokeWidth={1.6} color={toneInk(colours, tone)} />
      </View>
      <UbText variant="emptyTitle" align="center" accessibilityRole="header" style={styles.title}>
        {title}
      </UbText>
      {description ? (
        <UbText variant="body" tone="muted" align="center">
          {description}
        </UbText>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 40, paddingBottom: 40 },
  disc: { width: 120, height: 120, borderRadius: 60, alignItems: 'center', justifyContent: 'center' },
  title: { marginTop: 4 },
  action: { marginTop: 6, alignSelf: 'stretch' },
});

export const UbEmptyState = memo(UbEmptyStateBase);
