import type { IconName } from '../../../design-system/UbIcon';

import { GST_STATES } from './gstStates';

/**
 * The kinds of shop step 1 offers, in the canvas's order and words (Sign in
 * and setup, screen 11), each mapped to the server's stored kind (R-DEC-63).
 * "Something else" is the server's `other`.
 */
export const SETUP_KINDS: readonly { readonly key: string; readonly icon: IconName }[] = [
  { key: 'kirana', icon: 'box' },
  { key: 'medical', icon: 'shield' },
  { key: 'jewellery', icon: 'star' },
  { key: 'hardware', icon: 'wrench' },
  { key: 'electronics', icon: 'phone' },
  { key: 'other', icon: 'more' },
];

export const STEP_COUNT = 4;

/** A GSTIN's shape: 2-digit state, PAN, entity number, Z, check character. */
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * The GSTIN's own check character (its 15th), computed as the GST network
 * does. The server refuses a number whose check does not match; checking it
 * here says so under the field at once, instead of after the last step.
 */
export const gstinCheck = (first14: string): string => {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const p = B36.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
};

export const isGstin = (gstin: string): boolean => GSTIN_RE.test(gstin) && gstinCheck(gstin) === gstin[14];

/** The state a GSTIN belongs to, by its first two digits, or undefined. */
export const stateOfGstin = (gstin: string): (typeof GST_STATES)[number] | undefined =>
  isGstin(gstin) ? GST_STATES.find((s) => s.code === gstin.slice(0, 2)) : undefined;

export const stateName = (code: string, locale: string): string | undefined => {
  const row = GST_STATES.find((s) => s.code === code);
  if (!row) return undefined;
  return locale.startsWith('hi') ? row.hi : row.en;
};

/** A 10-digit Indian mobile, typed with or without spaces. */
export const isMobile = (digits: string): boolean => /^[6-9]\d{9}$/.test(digits);

/** The last 10 digits of an E.164 number, for prefilling the +91 field. */
export const localDigits = (e164: string | null | undefined): string => (e164 ?? '').replace(/\D/g, '').slice(-10);
