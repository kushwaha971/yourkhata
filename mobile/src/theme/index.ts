import { useColorScheme } from 'react-native';

/**
 * The theme every component reads, copied from the mobile design canvas
 * (owner, 3 Dec 2026: the app's design and styling must be the canvas's).
 * The canvas keeps its colours as one LIGHT and one DARK set in its phone
 * template (`Phone.dc.html`); these are those sets, key for key, so a screen
 * here and its artboard there are painted from the same values.
 *
 * Brand colours that do not change with the theme (the teal header and
 * floating button, the saffron main button and its ink) sit outside the two
 * sets, as they do on the canvas.
 */
export const LIGHT = {
  surface: '#ffffff',
  canvas: '#f6f7f9',
  ink: '#1b1e24',
  ink2: '#3d434d',
  muted: '#5e6470',
  line: '#e3e5e8',
  line2: '#eef0f2',
  fill: '#f1f3f5',
  strong: '#c9cdd3',
  ph: '#6b7280',
  chev: '#7e8794',
  keys: '#eceef1',
  get: '#1f7a1f',
  give: '#b3261e',
  tealInk: '#0a5c63',
  warn: '#8a4b00',
  info: '#2560e0',
  getBg: '#eef7ee',
  giveBg: '#fdf0ef',
  /** The pale red edge of a leaving action (Sign out). */
  giveLine: '#e9b5b1',
  tealBg: '#e6f4f5',
  warnBg: '#fff3df',
  infoBg: '#eaf0ff',
  onTone: '#ffffff',
} as const;

export type Palette = { readonly [K in keyof typeof LIGHT]: string };

export const DARK: Palette = {
  surface: '#1c1f24',
  canvas: '#121417',
  ink: '#eef0f3',
  ink2: '#c9cdd3',
  muted: '#a3a9b3',
  line: '#2e333a',
  line2: '#262a30',
  fill: '#262a30',
  strong: '#4a515b',
  ph: '#8a919b',
  chev: '#8a919b',
  keys: '#2a2e34',
  get: '#6cc46c',
  give: '#ff8a80',
  tealInk: '#6fcfd8',
  warn: '#f0b45a',
  info: '#8fb0ff',
  getBg: '#16301a',
  giveBg: '#3a1b19',
  giveLine: '#5a2a27',
  tealBg: '#11333a',
  warnBg: '#3a2c12',
  infoBg: '#1b2640',
  onTone: '#121417',
};

/** The same in both themes, as on the canvas. */
const TEAL = '#0e7c86';
const TEAL_SUB = '#c7e7ea';

/** WLB-01: a business's own colour, set by the root before it draws; null is the product's teal. */
let brandHex: string | null = null;
export const mix = (hex: string, to: string, t: number): string => {
  const a = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const b = [1, 3, 5].map((i) => parseInt(to.slice(i, i + 2), 16));
  return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
export const setBrandHex = (hex: string | null): void => {
  brandHex = hex && /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex.toLowerCase() : null;
};
export const getBrandHex = (): string | null => brandHex;

export const BRAND = {
  get teal(): string {
    return brandHex ?? TEAL;
  },
  get tealHeaderSub(): string {
    return brandHex ? mix(brandHex, '#ffffff', 0.75) : TEAL_SUB;
  },
  saffron: '#f59e1b',
  onSaffron: '#1b1e24',
  white: '#ffffff',
  snackBg: '#1b1e24',
  snackAction: '#9dd4d9',
  scrim: 'rgba(8,10,12,0.48)',
} as const;

export type ColourName = keyof Palette;

/** A tone names a colour and its tinted background together, as the canvas's C/T pairs do. */
export type Tone = 'get' | 'give' | 'teal' | 'warn' | 'muted' | 'ink' | 'info';
export const toneInk = (p: Palette, tone: Tone): string =>
  ({ get: p.get, give: p.give, teal: p.tealInk, warn: p.warn, muted: p.muted, ink: p.ink, info: p.info })[tone];
export const toneBg = (p: Palette, tone: Tone): string =>
  ({ get: p.getBg, give: p.giveBg, teal: p.tealBg, warn: p.warnBg, muted: p.fill, ink: p.fill, info: p.infoBg })[tone];

/** The canvas's spacing steps, in points. */
export const space = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;

/** Corner radius by what it rounds, as the Foundations page lists them. */
export const radius = {
  // Components v2 (owner-approved, 5 Dec 2026): rounder and softer throughout.
  key: 18,
  otp: 18,
  search: 28,
  note: 20,
  tile: 20,
  button: 28,
  field: 28,
  card: 20,
  chip: 20,
  dialog: 24,
  sheet: 28,
  pill: 999,
} as const;

/** Plus Jakarta Sans, each weight its own family (Android picks weight by family). */
const FAMILY = {
  regular: 'PlusJakartaSans-Regular',
  medium: 'PlusJakartaSans-Medium',
  semibold: 'PlusJakartaSans-SemiBold',
  bold: 'PlusJakartaSans-Bold',
  extrabold: 'PlusJakartaSans-ExtraBold',
} as const;
/**
 * Mukta for Hindi, as the canvas sets it ('Plus Jakarta Sans', 'Mukta'):
 * Plus Jakarta Sans has no Devanagari, and when Android draws Hindi with a
 * fallback font it measures the line with the wrong one and cuts words short
 * ("देने हैं" drawn as "देने") — found on the emulator, invisible to Jest.
 */
const MUKTA = {
  regular: 'Mukta-Regular',
  medium: 'Mukta-Medium',
  semibold: 'Mukta-SemiBold',
  bold: 'Mukta-Bold',
  extrabold: 'Mukta-ExtraBold',
} as const;
export type Weight = keyof typeof FAMILY;
export type Script = 'latin' | 'deva';
export const fontFamily = (weight: Weight, script: Script = 'latin'): string => (script === 'deva' ? MUKTA : FAMILY)[weight];
/** Devanagari's marks above and below the line need more room than Latin. */
export const LINE_SCALE: Readonly<Record<Script, number>> = { latin: 1, deva: 1.15 };

/**
 * Every text style the canvas uses, by name. A screen picks a variant; it
 * never writes a font size of its own. Values are the canvas's px, which
 * React Native takes 1:1 as points.
 */
export const TYPE = {
  /** Sign-in and form titles. */
  largeTitle: { fontSize: 28, lineHeight: 34, weight: 'extrabold' },
  /** A tab's own screen title ("Money Book"). */
  pageTitle: { fontSize: 26, lineHeight: 32, weight: 'extrabold' },
  /** A pushed screen's title, beside the back arrow. */
  screenTitle: { fontSize: 20, lineHeight: 26, weight: 'extrabold' },
  heroFigure: { fontSize: 26, lineHeight: 32, weight: 'extrabold' },
  /** A summary tile's figure when there are two tiles; tileFigureSm for three. */
  tileFigure: { fontSize: 21, lineHeight: 26, weight: 'extrabold' },
  tileFigureSm: { fontSize: 17, lineHeight: 26, weight: 'extrabold' },
  amountBig: { fontSize: 44, lineHeight: 52, weight: 'extrabold' },
  sheetTitle: { fontSize: 19, lineHeight: 25, weight: 'extrabold' },
  emptyTitle: { fontSize: 20, lineHeight: 26, weight: 'extrabold' },
  otpDigit: { fontSize: 24, lineHeight: 30, weight: 'bold' },
  rowTitle: { fontSize: 15, lineHeight: 21, weight: 'semibold' },
  body: { fontSize: 15, lineHeight: 22, weight: 'regular' },
  input: { fontSize: 16, lineHeight: 22, weight: 'regular' },
  inputValue: { fontSize: 16, lineHeight: 22, weight: 'semibold' },
  button: { fontSize: 16, lineHeight: 20, weight: 'bold' },
  textButton: { fontSize: 15, lineHeight: 20, weight: 'semibold' },
  fieldLabel: { fontSize: 14, lineHeight: 20, weight: 'semibold' },
  chip: { fontSize: 14, lineHeight: 18, weight: 'semibold' },
  action: { fontSize: 14, lineHeight: 18, weight: 'bold' },
  snack: { fontSize: 14, lineHeight: 20, weight: 'regular' },
  caption: { fontSize: 13, lineHeight: 18, weight: 'regular' },
  sectionHead: { fontSize: 17, lineHeight: 23, weight: 'bold' },
  amount: { fontSize: 15, lineHeight: 20, weight: 'extrabold' },
  amountWord: { fontSize: 12, lineHeight: 16, weight: 'semibold' },
  tileLabel: { fontSize: 12, lineHeight: 16, weight: 'semibold' },
  badge: { fontSize: 12, lineHeight: 16, weight: 'bold' },
  small: { fontSize: 12, lineHeight: 16, weight: 'regular' },
  tab: { fontSize: 11, lineHeight: 13, weight: 'semibold' },
  tabActive: { fontSize: 11, lineHeight: 13, weight: 'bold' },
} as const satisfies Record<string, { fontSize: number; lineHeight: number; weight: Weight }>;
export type TypeVariant = keyof typeof TYPE;

/** Minimum touch target; the money buttons are 54. */
export const TOUCH_TARGET = 44;

const branded = (p: Palette, dark: boolean, hex: string): Palette => ({
  ...p,
  tealInk: dark ? mix(hex, '#ffffff', 0.45) : mix(hex, '#000000', 0.3),
  tealBg: dark ? mix(hex, '#000000', 0.72) : mix(hex, '#ffffff', 0.9),
});
const cache = new Map<string, Palette>();
/** The theme's set; with a business colour, its teal ink and tint follow that colour (the website's ramp, BR-1). */
export const useColours = (): Palette => {
  const dark = useColorScheme() === 'dark';
  if (!brandHex) return dark ? DARK : LIGHT;
  const key = `${dark}:${brandHex}`;
  let p = cache.get(key);
  if (!p) cache.set(key, (p = branded(dark ? DARK : LIGHT, dark, brandHex)));
  return p;
};
