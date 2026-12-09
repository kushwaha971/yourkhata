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
  // A saved draft is not a bill yet: nothing is owed on it (the website's "Draft").
  if (bill.status === 'draft') return { key: 'sales.status.draft', tone: 'muted' };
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

/** The dates a query asks for: its own range when "Between dates" is set, else its preset's. */
export const queryRange = (query: { preset: BillPreset; range?: { from: string; to: string } | null }, today: string): { dateFrom: string; dateTo: string } =>
  query.range ? { dateFrom: query.range.from, dateTo: query.range.to } : billRange(query.preset, today);

/** A typed day, dd/mm/yyyy (one-digit day and month allowed), as an ISO date — null unless it is a real date. */
export const parseDayInput = (text: string): string | null => {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text.trim());
  if (!m) return null;
  const iso = `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
};
/** An ISO day as the phone shows and takes it: dd/mm/yyyy (the owner's row date format). */
export const dayInputOf = (iso: string): string => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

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
