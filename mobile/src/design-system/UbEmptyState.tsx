import { memo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, space, useColours, type ColourName } from '../theme';

import { UbText } from './UbText';

/**
 * The web's `UbEmptyState` and its three meanings, which must never look
 * alike: `firstUse` (nothing yet — an invitation), `filtered` (something
 * exists, the search hid it), `error` (we failed — announced as an alert).
 */
export type UbEmptyStateVariant = 'firstUse' | 'filtered' | 'error';

const PANEL: Readonly<Record<UbEmptyStateVariant, { bg: ColourName; border: ColourName }>> = {
  firstUse: { bg: 'surfaceCard', border: 'borderHairline' },
  filtered: { bg: 'surfaceCard', border: 'borderHairline' },
  error: { bg: 'errorDim', border: 'error' },
};

function UbEmptyStateBase({
  variant,
  title,
  description,
  action,
  testID,
}: Readonly<{ variant: UbEmptyStateVariant; title: string; description?: string; action?: ReactNode; testID?: string }>) {
  const colours = useColours();
  const panel = PANEL[variant];
  return (
    <View
      testID={testID ?? `empty-${variant}`}
      accessibilityRole={variant === 'error' ? 'alert' : undefined}
      style={[styles.panel, { backgroundColor: colours[panel.bg], borderColor: colours[panel.border] }]}
    >
      <UbText variant="rowTitle" align="center" accessibilityRole="header">
        {title}
      </UbText>
      {description ? (
        <UbText variant="bodySm" tone="secondary" align="center">
          {description}
        </UbText>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    alignItems: 'center',
    gap: space[2],
    paddingHorizontal: space[4],
    paddingVertical: space[6],
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  action: { marginTop: space[2] },
});

export const UbEmptyState = memo(UbEmptyStateBase);
