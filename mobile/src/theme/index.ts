import { useColorScheme } from 'react-native';

import { TOKENS } from './tokens.generated';

/**
 * The theme every component reads. Colours, spacing and radii are the web's
 * own tokens (generated, never typed here); the type scale is the design's
 * CSS as the web's components apply it, measured in px, which React Native
 * takes 1:1 as density-independent points — the same unit a phone browser
 * renders the web in, so a 14 px label is the same size in both.
 */

export type Palette = { readonly [K in keyof typeof TOKENS.light]: string };
export type ColourName = keyof Palette;

export const space = TOKENS.space;
export const radius = TOKENS.radius;

/**
 * The web's font stack is Plus Jakarta Sans for Latin and Mukta for
 * Devanagari (`--font-sans`). The app bundles both under these names
 * (`assets/fonts`, linked by `react-native.config.js`), and RN picks the
 * weight from the family name on Android, so each weight is its own family.
 */
const FAMILY = {
  regular: 'PlusJakartaSans-Regular',
  medium: 'PlusJakartaSans-Medium',
  semibold: 'PlusJakartaSans-SemiBold',
  bold: 'PlusJakartaSans-Bold',
  extrabold: 'PlusJakartaSans-ExtraBold',
} as const;
export type Weight = keyof typeof FAMILY;
export const fontFamily = (weight: Weight): string => FAMILY[weight];

/**
 * Named text styles, each one a size the design uses for a purpose. A screen
 * picks a variant; it never writes a font size of its own.
 */
export const TYPE = {
  /** Page title (`UbPageHeader` h1 on a phone). */
  title: { fontSize: 20, lineHeight: 26, weight: 'bold' },
  /** Auth heading. */
  heading: { fontSize: 22, lineHeight: 28, weight: 'bold' },
  /** Figure card's number: 20 px 800. */
  figure: { fontSize: 20, lineHeight: 24, weight: 'extrabold' },
  body: { fontSize: 15, lineHeight: 22, weight: 'regular' },
  /** A list row's name: 14 px 500. */
  rowTitle: { fontSize: 14, lineHeight: 20, weight: 'medium' },
  /** A row's amount: 14 px 700. */
  amount: { fontSize: 14, lineHeight: 17, weight: 'bold' },
  bodySm: { fontSize: 13, lineHeight: 18, weight: 'regular' },
  /** `.btn` — 14 px 600 (owner, 1 Nov 2026). */
  button: { fontSize: 14, lineHeight: 20, weight: 'semibold' },
  buttonLg: { fontSize: 15, lineHeight: 20, weight: 'semibold' },
  /** A row's caption: 12.5 px. */
  caption: { fontSize: 12.5, lineHeight: 17, weight: 'regular' },
  /** Figure card's label: 12 px 600. */
  label: { fontSize: 12, lineHeight: 16, weight: 'semibold' },
  small: { fontSize: 12, lineHeight: 15, weight: 'regular' },
} as const satisfies Record<string, { fontSize: number; lineHeight: number; weight: Weight }>;
export type TypeVariant = keyof typeof TYPE;

/** Minimum touch target (WCAG 2.5.5 / Android 48 dp; the web's `min-h-11` is 44). */
export const TOUCH_TARGET = 44;

export const useColours = (): Palette => {
  const scheme = useColorScheme();
  return scheme === 'dark' ? TOKENS.dark : TOKENS.light;
};
