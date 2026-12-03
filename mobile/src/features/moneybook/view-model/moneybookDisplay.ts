import type { TranslateFn } from '../../../i18n/useTranslation';
import { daysBetweenIso } from '../../../utils/dates';
import { absMoney, formatInr } from '../../../utils/money';
import type { Person } from '../types';

/**
 * How the Money Book says money and days — ported line for line from the web's
 * `moneybookDisplay.ts`, so a row reads "Today · Rent share  ₹4,500 To get"
 * identically in the browser and the app. No React; ids and strings only.
 */

/** ₹4,500 — the design's figures carry no paise when there are none. */
export const rupees = (value: string | null | undefined): string => {
  const text = formatInr(value ? absMoney(value) : '0.00');
  return text.endsWith('.00') ? text.slice(0, -3) : text;
};

export type Side = 'get' | 'give' | 'settled';

/** + they owe you (to get), − you owe them (to give). */
export const sideOf = (balance: string): Side => {
  const n = Number(balance);
  if (n > 0) return 'get';
  if (n < 0) return 'give';
  return 'settled';
};

export const SIDE_WORD: Readonly<Record<Side, string>> = {
  get: 'moneybook.side.get',
  give: 'moneybook.side.give',
  settled: 'moneybook.side.settled',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "12 Oct" (or "12 Oct 2025" from another year). Month names stay Latin in Hindi, as on the web. */
export const shortDate = (iso: string, today: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const label = `${d} ${MONTHS[(m ?? 1) - 1]}`;
  return iso.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${y}`;
};

/** "Today", "Yesterday", "3 days ago" within a week, then "12 Oct". */
export const dayLabel = (iso: string, today: string, t: TranslateFn): string => {
  const days = daysBetweenIso(iso, today);
  if (days === 0) return t('moneybook.day.today');
  if (days === 1) return t('moneybook.day.yesterday');
  if (days > 1 && days < 7) return t('moneybook.day.daysAgo', { count: days });
  return shortDate(iso, today);
};

/** The list row's second line: "Today · Rent share", or the day alone. */
export const lastEntryLine = (person: Person, today: string, t: TranslateFn): string => {
  if (!person.lastEntryDate) return t('moneybook.people.noEntries');
  const day = dayLabel(person.lastEntryDate, today, t);
  return person.lastEntryNote ? `${day} · ${person.lastEntryNote}` : day;
};

const IST_MS = 330 * 60_000;

/** "2:40 pm" — the time an entry was written, in India's time whatever the phone's zone. */
export const timeOfDay = (isoDateTime: string): string => {
  const at = new Date(Date.parse(isoDateTime) + IST_MS);
  const h = at.getUTCHours();
  const m = String(at.getUTCMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
};

/** "Nov 2026" for a `YYYY-MM-DD`. */
export const monthLabel = (iso: string): string => {
  const [y, m] = iso.split('-').map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${y}`;
};

/** Entries grouped under their day, newest day first, keeping each day's order. */
export const byDay = <T extends { entryDate: string }>(rows: readonly T[]): { day: string; rows: T[] }[] => {
  const groups: { day: string; rows: T[] }[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.day === row.entryDate) last.rows.push(row);
    else groups.push({ day: row.entryDate, rows: [row] });
  }
  return groups;
};

/** The person's balance after adding `amount` on `kind`'s side: gave raises what they owe you. */
export const balanceAfter = (balance: string, kind: 'gave' | 'got', amount: string): string => {
  const paise = Math.round(Number(balance) * 100) + (kind === 'gave' ? 1 : -1) * Math.round(Number(amount || '0') * 100);
  return (paise / 100).toFixed(2);
};
