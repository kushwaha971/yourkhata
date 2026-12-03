import { memo } from 'react';
import { Pressable, StatusBar, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { initialsOf } from '../utils/text';
import { BRAND, toneInk, useColours, type Tone } from '../theme';

import { UbIcon } from './UbIcon';
import { UbText } from './UbText';

/**
 * The canvas's teal header for one person's (or party's, student's,
 * borrower's) page: back, initials, name and number, then a white card with
 * the balance in its tone and one action beside it (Remind).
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
  const insets = useSafeAreaInsets();
  const ink = toneInk(colours, tone);
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <StatusBar barStyle="light-content" />
      <View style={styles.top}>
        <Pressable testID="person-back" accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} hitSlop={8} style={styles.icon}>
          <UbIcon name="back" size={24} strokeWidth={2.2} color={BRAND.white} />
        </Pressable>
        <View style={styles.disc}>
          <UbText variant="rowTitle" tone="white" weight="bold">
            {initialsOf(name).toUpperCase()}
          </UbText>
        </View>
        <View style={styles.name}>
          <UbText variant="sheetTitle" tone="white" weight="bold" numberOfLines={1}>
            {name}
          </UbText>
          {sub ? (
            <UbText variant="caption" tone="tealSub" numberOfLines={1}>
              {sub}
            </UbText>
          ) : null}
        </View>
      </View>
      <View style={[styles.card, { backgroundColor: colours.surface }]}>
        <View style={styles.cardText}>
          <UbText variant="caption" weight="semibold" style={{ color: ink }}>
            {label}
          </UbText>
          <UbText testID="person-balance" variant="heroFigure" tabular style={{ color: ink }} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </UbText>
        </View>
        {action ? (
          <Pressable testID={action.testID} accessibilityRole="button" onPress={action.onPress} style={[styles.action, { borderColor: BRAND.teal }]}>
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
  header: { backgroundColor: BRAND.teal, paddingHorizontal: 8, paddingBottom: 16, gap: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, minWidth: 0, paddingLeft: 6 },
  card: { marginHorizontal: 8, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  cardText: { flex: 1, minWidth: 0 },
  action: { height: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, justifyContent: 'center' },
});

export const UbHeroHeader = memo(UbHeroHeaderBase);
