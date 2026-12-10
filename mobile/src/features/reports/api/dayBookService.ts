import { api } from '../../../api/client';
import type { TranslateFn } from '../../../i18n/useTranslation';

/** Dev's `dayBookService.ts` and `dayBookDisplay.ts` for the phone. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export const TYPE_GROUPS = {
  sales: ['sale', 'credit_note'],
  purchases: ['purchase'],
  payments: ['payment_in', 'payment_out'],
  expenses: ['expense'],
  khata: ['manual_gave', 'manual_got', 'opening', 'write_off', 'reversal'],
  stock: ['stock_adjustment'],
} as const;
export type TypeFilter = keyof typeof TYPE_GROUPS;
export const TYPE_FILTERS = Object.keys(TYPE_GROUPS) as TypeFilter[];

export interface DayRow {
  readonly id: string;
  readonly type: string;
  readonly void: boolean;
  readonly date: string;
  readonly time: string | null;
  readonly number: string | null;
  readonly party: string | null;
  readonly walkInName: string | null;
  readonly amount: string | null;
  readonly amountDue: string | null;
  readonly moneyIn: string | null;
  readonly moneyOut: string | null;
  readonly detail: string | null;
}
export interface DayBook {
  readonly rows: DayRow[];
  readonly count: number;
  readonly moneyIn: string;
  readonly moneyOut: string;
  readonly opening: { cash: string; bank: string } | null;
  readonly closing: { cash: string; bank: string } | null;
}

const cb = (w: unknown) => (w ? { cash: String((w as Wire).cash ?? '0.00'), bank: String((w as Wire).bank ?? '0.00') } : null);

/** The report's query string — also what Export sends (RPT-08). */
export const dayBookParams = (f: { dateFrom: string; dateTo: string; types: TypeFilter[]; includeVoid: boolean }) => ({
  date_from: f.dateFrom,
  date_to: f.dateTo,
  ...(f.types.length ? { type: f.types.flatMap((g) => TYPE_GROUPS[g]).join(',') } : {}),
  ...(f.includeVoid ? { include_void: 'true' } : {}),
  page_size: 100,
});

export const getDayBook = async (f: { dateFrom: string; dateTo: string; types: TypeFilter[]; includeVoid: boolean }, signal?: AbortSignal): Promise<DayBook> => {
  const { data } = await api.get('/reports/day-book', {
    signal,
    params: dayBookParams(f),
  });
  const d = data.data as Wire;
  const totals = (d.totals ?? {}) as Wire;
  const meta = (data.meta ?? {}) as Wire;
  const visible = meta.balances_visible !== false;
  return {
    rows: ((d.rows ?? []) as Wire[]).map((r) => ({
      id: String(r.id),
      type: String(r.type),
      void: Boolean(r.void),
      date: String(r.date),
      time: s(r.time),
      number: s(r.number),
      party: s((r.party as Wire | null)?.name),
      walkInName: s(r.walk_in_name),
      amount: s(r.amount),
      amountDue: s(r.amount_due),
      moneyIn: s(r.money_in),
      moneyOut: s(r.money_out),
      detail: s(r.detail),
    })),
    count: Number(totals.count ?? 0),
    moneyIn: String(totals.money_in ?? '0.00'),
    moneyOut: String(totals.money_out ?? '0.00'),
    opening: visible ? cb(d.opening) : null,
    closing: visible ? cb(d.closing) : null,
  };
};

const KNOWN = new Set(['sale', 'credit_note', 'purchase', 'payment_in', 'payment_out', 'expense', 'manual_gave', 'manual_got', 'opening', 'write_off', 'reversal', 'correction', 'stock_adjustment']);
export const baseType = (r: Pick<DayRow, 'type'>) => r.type.replace(/_void$/, '');
export const typeLabelId = (r: Pick<DayRow, 'type'>) => `reports.daybook.type.${KNOWN.has(baseType(r)) ? baseType(r) : 'other'}`;
const COUNTER = ['sale', 'credit_note', 'payment_in', 'payment_out'];
/** Dev's `rowWhat`: the party, else Walk-in on a counter row, else the type. */
export const rowWhat = (r: DayRow, t: TranslateFn) => r.party || r.walkInName || t(COUNTER.includes(baseType(r)) ? 'reports.daybook.walkIn' : typeLabelId(r));
/** Dev's `rowWhich`: the type with its number, or an expense's category / an adjustment's reason. */
export const rowWhich = (r: DayRow, t: TranslateFn) => {
  const type = t(typeLabelId(r));
  if (baseType(r) === 'expense' && r.detail) return t('reports.daybook.which.detail', { type, detail: r.detail });
  if (baseType(r) === 'stock_adjustment' && r.detail) return t('reports.daybook.which.detail', { type, detail: t(`reports.daybook.adjustment.${r.detail}`) });
  return r.number ? `${type} ${r.number}` : type;
};
/** Dev's `rowAmountWord`: money in or out, else paid / on credit / part paid for a bill, else total. */
export const rowAmount = (r: DayRow): { id: string; value: string | null; direction: 'in' | 'out' | null } => {
  if (r.moneyIn) return { id: 'reports.daybook.amount.in', value: r.moneyIn, direction: 'in' };
  if (r.moneyOut) return { id: 'reports.daybook.amount.out', value: r.moneyOut, direction: 'out' };
  const b = baseType(r);
  if ((b === 'sale' || b === 'purchase') && r.amount && r.amountDue !== null) {
    const due = Number(r.amountDue);
    return { id: due <= 0 ? 'reports.daybook.amount.paid' : due >= Number(r.amount) ? 'reports.daybook.amount.credit' : 'reports.daybook.amount.part', value: r.amount, direction: null };
  }
  return { id: 'reports.daybook.amount.total', value: r.amount, direction: null };
};
