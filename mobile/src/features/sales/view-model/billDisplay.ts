import type { TranslateFn } from '../../../i18n/useTranslation';
import type { Tone } from '../../../theme';
import { daysBetweenIso } from '../../../utils/dates';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import type { BillRow, DraftLine } from '../types';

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

/** Who the bill is for: the party, the walk-in's own name, or "Walk-in". */
export const billWho = (bill: Pick<BillRow, 'partyName' | 'walkInName'>, t: TranslateFn): string =>
  bill.partyName || bill.walkInName || t('app.sales.walkIn');

/** Cash when it was paid on the spot, Credit when it went on a khata. */
export const billHow = (bill: Pick<BillRow, 'partyId' | 'amountDue' | 'grandTotal'>, t: TranslateFn): string =>
  t(bill.partyId && Number(bill.amountDue) > 0 ? 'app.sales.credit' : 'app.sales.cash');

const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** The strip's days: the four before today, then Today (v2 screen 22). */
export const stripDays = (today: string, t: TranslateFn, count = 5) =>
  Array.from({ length: count }, (_, i) => {
    const iso = new Date(Date.parse(`${today}T00:00:00Z`) - (count - 1 - i) * 86_400_000).toISOString().slice(0, 10);
    const weekday = new Date(`${iso}T00:00:00Z`).getUTCDay();
    const isToday = daysBetweenIso(iso, today) === 0;
    const top = isToday ? t('moneybook.day.today') : t(`app.sales.wd.${WEEKDAY_KEYS[weekday]}`);
    return { value: iso, top, date: String(Number(iso.slice(8))), label: isToday ? t('moneybook.day.today') : shortDate(iso, today) };
  });

/**
 * The items' price × qty while a bill is being written. It is labelled as
 * the ITEMS' total, never the bill's: GST on a tax-exclusive price is the
 * server's to add, and the saved bill shows the server's figure.
 */
export const itemsTotal = (lines: readonly DraftLine[]): string =>
  lines.reduce((sum, l) => sum + Math.round(Number(l.item.sellingPrice) * 100) * l.qty, 0) / 100 + '';

/** "2", "2.5" — a quantity as a person writes it. */
export const qtyText = (qty: string | number): string => String(Number(qty));
