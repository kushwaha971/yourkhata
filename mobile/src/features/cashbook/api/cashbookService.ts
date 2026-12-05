import { api } from '../../../api/client';

/**
 * EXP-03 — the cashbook's one read, the web's `cashbookService.ts`. Figures
 * carry only the buckets the server sent: a member scoped to today's till
 * gets no bank figure, and none is invented here.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export type CashBucket = 'cash' | 'bank';
export type BucketFilter = 'all' | CashBucket;
export interface CashFigures {
  readonly cash?: string;
  readonly bank?: string;
  readonly total: string;
}
export interface CashRow {
  readonly id: string;
  /** `<payment id>:<line>` for a payment, the expense's id for an expense (BR-3). */
  readonly sourceId: string;
  /** When it happened (ISO); today's rows show the time alone. */
  readonly at: string;
  readonly sourceType: string;
  readonly direction: 'in' | 'out';
  readonly mode: string | null;
  readonly upiApp: string | null;
  readonly bucket: CashBucket;
  readonly amount: string;
  readonly party: { readonly id: string; readonly name: string } | null;
  readonly category: string | null;
  readonly number: string | null;
  readonly reference: string;
  readonly note: string;
  readonly runningAfter: CashFigures;
}
export interface CashDay {
  readonly date: string;
  readonly opening: CashFigures;
  readonly in: CashFigures;
  readonly out: CashFigures;
  readonly closing: CashFigures;
  readonly voidedCount: number;
  readonly rows: CashRow[];
}
export interface Cashbook {
  readonly range: { readonly dateFrom: string; readonly dateTo: string; readonly opening: CashFigures; readonly in: CashFigures; readonly out: CashFigures; readonly closing: CashFigures };
  readonly days: CashDay[];
  readonly byCategory: { readonly name: string; readonly amount: string }[];
  readonly scope: 'full' | 'today_cash';
  /** The server's: has this business ever moved money? `null` from an older server. */
  readonly hasAny: boolean | null;
}

const fig = (w: unknown): CashFigures => {
  const o = (w ?? {}) as Wire;
  return { ...(o.cash != null ? { cash: str(o.cash) } : {}), ...(o.bank != null ? { bank: str(o.bank) } : {}), total: str(o.total) || '0.00' };
};

/** `null` filters: a till-scoped member sends nothing, the one request that cannot be refused (FR-13). */
export const getCashbook = async (f: { dateFrom: string; dateTo: string; bucket: BucketFilter } | null, signal?: AbortSignal): Promise<Cashbook> => {
  const { data } = await api.get('/cashbook', { signal, params: f ? { date_from: f.dateFrom, date_to: f.dateTo, bucket: f.bucket } : undefined });
  const d = data.data as Wire;
  const r = d.range as Wire;
  return {
    range: { dateFrom: str(r.date_from), dateTo: str(r.date_to), opening: fig(r.opening), in: fig(r.in), out: fig(r.out), closing: fig(r.closing) },
    days: ((d.days ?? []) as Wire[]).map((day) => ({
      date: str(day.date),
      opening: fig(day.opening),
      in: fig(day.in),
      out: fig(day.out),
      closing: fig(day.closing),
      voidedCount: Number(day.voided_count) || 0,
      rows: ((day.rows ?? []) as Wire[]).map((w) => ({
        id: str(w.id),
        sourceId: str(w.source_id),
        at: str(w.at),
        sourceType: str(w.source_type),
        direction: w.direction === 'in' ? 'in' : 'out',
        mode: str(w.mode) || null,
        upiApp: str(w.upi_app) || null,
        bucket: w.bucket === 'bank' ? 'bank' : 'cash',
        amount: str(w.amount) || '0.00',
        party: w.party ? { id: str((w.party as Wire).id), name: str((w.party as Wire).name) } : null,
        category: w.category ? str((w.category as Wire).name) : null,
        number: str(w.number) || null,
        reference: str(w.reference),
        note: str(w.note),
        runningAfter: fig(w.running_after),
      })),
    })),
    byCategory: ((((d.breakdown ?? {}) as Wire).by_category ?? []) as Wire[]).map((c) => ({ name: str(c.name), amount: str(c.amount) })),
    scope: d.scope === 'today_cash' ? 'today_cash' : 'full',
    hasAny: typeof (data.meta as Wire | undefined)?.has_any === 'boolean' ? ((data.meta as Wire).has_any as boolean) : null,
  };
};

/** The web's `countDifference`: counted cash against what the book expects in the drawer. */
export const countDifference = (expected: string, counted: string): { kind: 'matches' | 'short' | 'extra'; amount: string } | null => {
  if (!counted.trim()) return null;
  const delta = Math.round(Number(counted) * 100) - Math.round(Number(expected) * 100);
  if (delta === 0) return { kind: 'matches', amount: '0.00' };
  return { kind: delta < 0 ? 'short' : 'extra', amount: (Math.abs(delta) / 100).toFixed(2) };
};
