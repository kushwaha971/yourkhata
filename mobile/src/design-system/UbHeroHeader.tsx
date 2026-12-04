import { memo } from 'react';
import { Pressable, StatusBar, StyleSheet, useColorScheme, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { toneInk, useColours, type Tone } from '../theme';

import { UbAvatar } from './UbAvatar';
import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * One person's (or party's, student's, borrower's) page header, Components
 * v2 (item 25): a round back button, then one compact line — coloured
 * initials with the name and number beside them — then a soft card with the
 * balance in its tone and one action as a light-teal pill (Remind).
 */
function UbHeroHeaderBase({
  name,
  sub,
  label,
  value,
  tone,
  backLabel,
  onBack,
  action,
}: Readonly<{
  name: string;
  sub?: string;
  label: string;
  value: string;
  tone: Tone;
  backLabel: string;
  onBack: () => void;
  action?: { label: string; onPress: () => void; testID?: string };
}>) {
  const colours = useColours();
  const dark = useColorScheme() === 'dark';
  const insets = useSafeAreaInsets();
  const ink = toneInk(colours, tone);
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8, backgroundColor: colours.surface }]}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {/* Compact (owner, 5 Dec): back, then the picture with the name beside it, so the
          screen's space goes to the money rather than to a big centred portrait. */}
      <View style={styles.top}>
        <Pressable
          testID="person-back"
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          onPress={onBack}
          style={({ pressed }) => [styles.round, { backgroundColor: pressed ? colours.line : colours.fill }]}
        >
          <UbIcon name="back" size={22} strokeWidth={2.2} color={colours.ink} />
        </Pressable>
        <UbAvatar name={name} />
        <View style={styles.who}>
          <UbText variant="sheetTitle" numberOfLines={1} accessibilityRole="header">
            {name}
          </UbText>
          {sub ? (
            <UbText variant="caption" tone="muted" numberOfLines={1}>
              {sub}
            </UbText>
          ) : null}
        </View>
      </View>
      <View style={[styles.card, { backgroundColor: colours.fill }]}>
        <View style={styles.cardText}>
          <UbText variant="caption" weight="semibold" tone="muted">
            {label}
          </UbText>
          <UbText testID="person-balance" variant="heroFigure" tabular style={{ color: ink }} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </UbText>
        </View>
        {action ? (
          <Pressable testID={action.testID} accessibilityRole="button" onPress={action.onPress} style={[styles.action, { backgroundColor: colours.tealBg }]}>
            <UbText variant="action" tone="teal">
              {action.label}
            </UbText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingBottom: 16, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  round: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  who: { flex: 1, minWidth: 0 },
  card: { borderRadius: 24, paddingVertical: 14, paddingLeft: 18, paddingRight: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardText: { flex: 1, minWidth: 0 },
  action: { height: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: 'center' },
});

export const UbHeroHeader = memo(UbHeroHeaderBase);
