/**
 * Money as the web writes it (`frontend/src/utils/money.ts`): `₹1,23,456.50`,
 * Indian 2-2-3 grouping, Latin digits in both languages.
 *
 * The web formats with `Intl.NumberFormat('en-IN')` over decimal.js. The app
 * groups the decimal STRING itself instead: the server sends money as a
 * string, so no float ever touches it, and the output does not depend on how
 * much ICU locale data a given Android build of Hermes shipped with — a phone
 * that lacked `en-IN` would silently print `₹123,456.50`, which reads wrong.
 */
export type MoneyString = string;

const DP = 2;

/** `"-1234.5"` → `{ negative: true, rupees: "1234", paise: "50" }`; junk reads as zero. */
const parts = (value: MoneyString): { negative: boolean; rupees: string; paise: string } => {
  const m = /^\s*(-)?(\d*)(?:\.(\d*))?\s*$/.exec(value ?? '');
  if (!m || (!m[2] && !m[3])) return { negative: false, rupees: '0', paise: '00' };
  let rupees = (m[2] || '0').replace(/^0+(?=\d)/, '');
  let paise = (m[3] ?? '').padEnd(DP + 1, '0');
  // Half-up on the third decimal, carried through the string.
  if (Number(paise[DP]) >= 5) {
    // BigInt, not Number: a crore of crores is past 2^53 and would round wrong.
    const cents = (BigInt(rupees + paise.slice(0, DP)) + 1n).toString().padStart(DP + 1, '0');
    rupees = cents.slice(0, -DP);
    paise = cents.slice(-DP);
  } else {
    paise = paise.slice(0, DP);
  }
  const zero = /^0*$/.test(rupees) && /^0*$/.test(paise);
  return { negative: m[1] === '-' && !zero, rupees: rupees || '0', paise };
};

/** `"1234567"` → `"12,34,567"` — the last three, then pairs. */
const groupIndian = (digits: string): string => {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3);
  const tail = digits.slice(-3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${tail}`;
};

export const isNegativeAmount = (value: MoneyString): boolean => parts(value).negative;

/** `|value|` as a money string: `"-12.5"` → `"12.50"`. */
export const absMoney = (value: MoneyString): MoneyString => {
  const p = parts(value);
  return `${p.rupees}.${p.paise}`;
};

/** `formatInr("123456.5")` → `₹1,23,456.50`; a negative carries Intl's hyphen, as the web's does. */
export const formatInr = (value: MoneyString | null | undefined): string => {
  if (value === null || value === undefined || value === '') return '—';
  const p = parts(value);
  return `${p.negative ? '-' : ''}₹${groupIndian(p.rupees)}.${p.paise}`;
};

/** ₹4,500 — the design's figures carry no paise when there are none. */
export const rupees = (value: string | null | undefined): string => {
  const text = formatInr(value ? absMoney(value) : '0.00');
  return text.endsWith('.00') ? text.slice(0, -3) : text;
};
