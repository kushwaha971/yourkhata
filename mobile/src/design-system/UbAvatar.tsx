import { memo } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';

import { initialsOf } from '../utils/text';

import { UbText } from './UbText';

/**
 * Coloured initials, Components v2 (item 16): each person gets one of eight
 * soft colours, fixed by their name, so Ramesh is the same colour on every
 * screen and easy to spot in a long list. The money tone stays on the AMOUNT,
 * where it means something; a red disc said "owes you" before anyone read
 * the figure, and colour alone is not a meaning (item 22).
 * Decorative to a screen reader; the row carries the name.
 */
const LIGHT: readonly (readonly [string, string])[] = [
  ['#fde8d4', '#8a4b00'],
  ['#e3ecff', '#2560e0'],
  ['#e6f4f5', '#0a5c63'],
  ['#f6e4f3', '#8a2a7a'],
  ['#eaf5e3', '#3c6b12'],
  ['#fdf0ef', '#a1281f'],
  ['#efe9fb', '#5b3aa8'],
  ['#fff3d6', '#7a5a00'],
];
const DARK: readonly (readonly [string, string])[] = [
  ['#3a2a18', '#f5b979'],
  ['#1b2640', '#9db8ff'],
  ['#11333a', '#6fcfd8'],
  ['#36203a', '#e7a3dc'],
  ['#1f3318', '#a6d98a'],
  ['#3a1b19', '#ff9e95'],
  ['#2a2240', '#c3b0f5'],
  ['#3a3012', '#f0cd6a'],
];

/** The same name always lands on the same colour. */
export const avatarIndex = (name: string): number => {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + (ch.codePointAt(0) ?? 0)) % 1_000_003;
  return h % LIGHT.length;
};

function UbAvatarBase({ name, size = 44 }: Readonly<{ name: string; size?: number }>) {
  const [bg, ink] = (useColorScheme() === 'dark' ? DARK : LIGHT)[avatarIndex(name)];
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.disc, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}
    >
      <UbText variant={size > 56 ? 'screenTitle' : size < 32 ? 'chip' : 'rowTitle'} weight="bold" style={{ color: ink }}>
        {initialsOf(name).toUpperCase()}
      </UbText>
    </View>
  );
}

const styles = StyleSheet.create({
  disc: { alignItems: 'center', justifyContent: 'center' },
});

export const UbAvatar = memo(UbAvatarBase);
