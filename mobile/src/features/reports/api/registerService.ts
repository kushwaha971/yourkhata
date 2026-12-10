import { api } from '../../../api/client';

/** Dev's register reads: `/reports/sales-register` and `/reports/purchase-register`, document level. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export type RegisterBook = 'sales' | 'purchase';
export type TaxPreset = 'thisMonth' | 'lastMonth' | 'thisQuarter' | 'lastQuarter' | 'thisFy';
export const TAX_PRESETS: readonly TaxPreset[] = ['thisMonth', 'lastMonth', 'thisQuarter', 'lastQuarter', 'thisFy'];
export type StatusFilter = 'all' | 'unpaid' | 'paid';
const STATUSES: Readonly<Record<RegisterBook, Readonly<Record<StatusFilter, string>>>> = {
  sales: { all: '', unpaid: 'issued,partially_paid,overdue', paid: 'paid,applied' },
  purchase: { all: '', unpaid: 'recorded,partially_paid,overdue', paid: 'paid' },
};

export interface RegisterRow {
  readonly id: string;
  readonly date: string;
  readonly number: string;
  readonly kind: string;
  readonly status: string;
  readonly partyName: string;
  readonly isWalkIn: boolean;
  readonly grandTotal: string;
  readonly amountDue: string;
}
export interface Register {
  readonly rows: RegisterRow[];
  readonly count: number;
  readonly taxable: string;
  readonly tax: string;
  readonly total: string;
  readonly due: string;
  readonly hasAny: boolean | null;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const add = (y: number, m: number, delta: number): [number, number] => {
  const i = y * 12 + (m - 1) + delta;
  return [Math.floor(i / 12), (i % 12) + 1];
};
const qStart = (m: number) => {
  const off = (m - 4 + 12) % 12;
  return ((3 + off - (off % 3)) % 12) + 1;
};
/** Dev's `resolveTaxPeriod`: months and GST quarters of the April financial year. */
export const resolveTaxPeriod = (p: TaxPreset, today: string): { dateFrom: string; dateTo: string } => {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  if (p === 'thisMonth') return { dateFrom: iso(y, m, 1), dateTo: iso(y, m, d) };
  if (p === 'lastMonth') {
    const [ly, lm] = add(y, m, -1);
    return { dateFrom: iso(ly, lm, 1), dateTo: iso(ly, lm, lastDay(ly, lm)) };
  }
  const sm = qStart(m);
  const [qy, qm] = sm > m ? [y - 1, sm] : [y, sm];
  if (p === 'thisQuarter') return { dateFrom: iso(qy, qm, 1), dateTo: today };
  if (p === 'lastQuarter') {
    const [fy, fm] = add(qy, qm, -3);
    const [ty, tm] = add(qy, qm, -1);
    return { dateFrom: iso(fy, fm, 1), dateTo: iso(ty, tm, lastDay(ty, tm)) };
  }
  return { dateFrom: iso(m >= 4 ? y : y - 1, 4, 1), dateTo: today };
};

/** The report's path and query string — also what Export sends (RPT-08). */
export const registerPath = (book: RegisterBook): string => (book === 'sales' ? '/reports/sales-register' : '/reports/purchase-register');
export const registerParams = (book: RegisterBook, f: { dateFrom: string; dateTo: string; status: StatusFilter; includeVoid: boolean }) => ({
  date_from: f.dateFrom,
  date_to: f.dateTo,
  ...(STATUSES[book][f.status] ? { status: STATUSES[book][f.status] } : {}),
  ...(f.includeVoid ? { include_void: true } : {}),
  page: 1,
});

export const getRegister = async (book: RegisterBook, f: { dateFrom: string; dateTo: string; status: StatusFilter; includeVoid: boolean }, signal?: AbortSignal): Promise<Register> => {
  const { data } = await api.get(registerPath(book), { signal, params: registerParams(book, f) });
  const meta = (data.meta ?? {}) as Wire;
  const t = (meta.totals ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map((r) => ({
      id: s(r.id),
      date: s(r.date),
      number: s(r.number),
      kind: s(r.kind),
      status: s(r.status),
      partyName: s(r.party_name ?? r.supplier_name),
      isWalkIn: Boolean(r.is_walk_in),
      grandTotal: s(r.grand_total ?? r.line_total) || '0.00',
      amountDue: s(r.amount_due) || '0.00',
    })),
    count: Number(t.count ?? 0),
    taxable: s(t.taxable_total) || '0.00',
    tax: s(t.tax) || '0.00',
    total: s(t.grand_total) || '0.00',
    due: s(t.amount_due) || '0.00',
    hasAny: typeof meta.has_any === 'boolean' ? meta.has_any : null,
  };
};
