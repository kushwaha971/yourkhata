import type { TranslateFn } from '../../../i18n/useTranslation';
import type { Tone } from '../../../theme';
import type { BillPreset, BillRow, DraftLine } from '../types';

/**
 * How a bill reads on the phone, in the web's words (`invoiceDisplay.ts`):
 * Paid, Part paid, Due, Overdue — the badge says what is left to collect,
 * which is the question a shopkeeper has about a bill.
 */
export type BillBadge = { readonly key: string; readonly tone: Tone; readonly date?: string };

export const billBadge = (bill: Pick<BillRow, 'status' | 'amountDue' | 'isOverdue' | 'dueOn'>): BillBadge => {
  if (bill.status === 'void') return { key: 'app.sales.status.void', tone: 'muted' };
  if (!(Number(bill.amountDue) > 0)) return { key: 'app.sales.status.paid', tone: 'get' };
  if (bill.isOverdue) return { key: 'app.sales.status.overdue', tone: 'give' };
  if (bill.status === 'partially_paid') return { key: 'app.sales.status.part', tone: 'warn' };
  return { key: 'app.sales.status.due', tone: 'warn' };
};

/** Who the bill is for: the party, the walk-in's own name, or "Quick sale" (the website's word). */
export const billWho = (bill: Pick<BillRow, 'partyName' | 'walkInName'>, t: TranslateFn): string =>
  bill.partyName || bill.walkInName || t('sales.walkIn.label');

/** Cash when it was paid on the spot, Credit when it went on a khata. */
export const billHow = (bill: Pick<BillRow, 'partyId' | 'amountDue' | 'grandTotal'>, t: TranslateFn): string =>
  t(bill.partyId && Number(bill.amountDue) > 0 ? 'app.sales.credit' : 'app.sales.cash');

const shift = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
const pad = (n: number) => String(n).padStart(2, '0');

/** The website's presets (`resolveInvoicePreset`): weeks from Monday, the year from April, This FY ends today. */
export const BILL_PRESETS: readonly BillPreset[] = ['today', 'yesterday', 'thisWeek', 'thisMonth', 'thisFy', 'lastFy'];
export const DEFAULT_BILL_PRESET: BillPreset = 'thisMonth';
export const billRange = (preset: BillPreset, today: string): { dateFrom: string; dateTo: string } => {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const fy = m >= 4 ? y : y - 1;
  switch (preset) {
    case 'today':
      return { dateFrom: today, dateTo: today };
    case 'yesterday':
      return { dateFrom: shift(today, -1), dateTo: shift(today, -1) };
    case 'thisWeek':
      return { dateFrom: shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7)), dateTo: today };
    case 'thisFy':
      return { dateFrom: `${fy}-04-01`, dateTo: today };
    case 'lastFy':
      return { dateFrom: `${fy - 1}-04-01`, dateTo: `${fy}-03-31` };
    case 'thisMonth':
    default:
      return { dateFrom: `${y}-${pad(m)}-01`, dateTo: today };
  }
};

/** Bills under a heading per day — Today, Yesterday, then the date — in the order the server sent them. */
export const billDays = <T extends { documentDate: string }>(rows: readonly T[]): { day: string; rows: T[] }[] => {
  const out: { day: string; rows: T[] }[] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last.day === r.documentDate) last.rows.push(r);
    else out.push({ day: r.documentDate, rows: [r] });
  }
  return out;
};

/**
 * The items' price × qty while a bill is being written. It is labelled as
 * the ITEMS' total, never the bill's: GST on a tax-exclusive price is the
 * server's to add, and the saved bill shows the server's figure.
 */
export const itemsTotal = (lines: readonly DraftLine[]): string =>
  lines.reduce((sum, l) => sum + Math.round(Number(l.item.sellingPrice) * 100) * l.qty, 0) / 100 + '';

/** "2", "2.5" — a quantity as a person writes it. */
export const qtyText = (qty: string | number): string => String(Number(qty));
