import type { ExpensePreset } from '../types';

/** The web's `resolveExpensePreset`, against the shop's today (IST), never the device clock. */
const DAY = 86_400_000;
const shift = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const monthStart = (iso: string): string => `${iso.slice(0, 7)}-01`;

export const resolvePreset = (preset: ExpensePreset, today: string): { dateFrom: string; dateTo: string } => {
  switch (preset) {
    case 'today':
      return { dateFrom: today, dateTo: today };
    case 'yesterday':
      return { dateFrom: shift(today, -1), dateTo: shift(today, -1) };
    case 'thisWeek': {
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
      return { dateFrom: shift(today, -((weekday + 6) % 7)), dateTo: today };
    }
    case 'lastMonth': {
      const end = shift(monthStart(today), -1);
      return { dateFrom: monthStart(end), dateTo: end };
    }
    case 'thisFy': {
      const y = Number(today.slice(0, 4));
      return { dateFrom: `${Number(today.slice(5, 7)) >= 4 ? y : y - 1}-04-01`, dateTo: today };
    }
    case 'thisMonth':
    default:
      return { dateFrom: monthStart(today), dateTo: today };
  }
};

/** "PhonePe" rather than "UPI" when the app is known — the web's `modeLabelId`. */
export const modeKey = (mode: string | null, upiApp: string | null): string | null => {
  if (!mode) return null;
  if (mode === 'upi' && upiApp) return `ledger.upiApp.${upiApp}`;
  return `ledger.mode.${mode}`;
};
