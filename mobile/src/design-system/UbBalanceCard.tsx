import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BRAND } from '../theme';

import { UbGradient } from './UbGradient';
import { UbText } from './UbText';

/**
 * The balance card, Components v2 (item 9): one teal card that answers "how
 * is my shop today" at a glance — the figure that matters most large on the
 * left, the second one on the right, and the next step as a white pill
 * inside it. Either figure may be absent (the server left it out for this
 * role); then that side is simply not drawn, never a ₹0.
 */
export interface UbBalanceFigure {
  readonly label: string;
  readonly value: string;
  readonly sub?: string;
}

function UbBalanceCardBase({
  main,
  side,
  action,
  testID,
}: Readonly<{ main?: UbBalanceFigure; side?: UbBalanceFigure; action?: { label: string; onPress: () => void; testID?: string }; testID?: string }>) {
  if (!main && !side) return null;
  return (
    <View testID={testID} style={[styles.card, { backgroundColor: BRAND.teal }]}>
      <UbGradient />
      <View style={styles.top}>
        {main ? (
          <View style={styles.main} accessible accessibilityLabel={`${main.label}: ${main.value}${main.sub ? `, ${main.sub}` : ''}`}>
            <UbText variant="caption" style={{ color: BRAND.tealHeaderSub }}>
              {main.label}
            </UbText>
            <UbText variant="heroFigure" tone="white" tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
              {main.value}
            </UbText>
            {main.sub ? (
              <UbText variant="caption" style={{ color: BRAND.tealHeaderSub }}>
                {main.sub}
              </UbText>
            ) : null}
          </View>
        ) : null}
        {side ? (
          <View style={styles.side} accessible accessibilityLabel={`${side.label}: ${side.value}${side.sub ? `, ${side.sub}` : ''}`}>
            <UbText variant="caption" align="right" style={{ color: BRAND.tealHeaderSub }}>
              {side.label}
            </UbText>
            <UbText variant="tileFigureSm" tone="white" tabular align="right" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>
              {side.value}
            </UbText>
            {side.sub ? (
              <UbText variant="caption" align="right" style={{ color: BRAND.tealHeaderSub }}>
                {side.sub}
              </UbText>
            ) : null}
          </View>
        ) : null}
      </View>
      {action ? (
        <Pressable
          testID={action.testID}
          accessibilityRole="button"
          onPress={action.onPress}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <UbText variant="button" style={{ color: BRAND.teal }}>
            {action.label}
          </UbText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 24, padding: 16, gap: 14, overflow: 'hidden' },
  top: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0 },
  side: { flexShrink: 1, alignItems: 'flex-end', maxWidth: '50%' },
  action: { height: 48, borderRadius: 24, backgroundColor: BRAND.white, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.9 },
});

export const UbBalanceCard = memo(UbBalanceCardBase);
