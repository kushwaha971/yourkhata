import { api } from '../../../api/client';

/** Dev's `profitReportService.ts`: `/reports/profit` by item, customer, category or bill. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));
const sn = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export const PROFIT_GROUPS = ['item', 'party', 'category', 'bill'] as const;
export type ProfitGroup = (typeof PROFIT_GROUPS)[number];

export interface ProfitRow {
  readonly key: string;
  readonly name: string | null;
  readonly party: string | null;
  readonly saleValue: string;
  readonly cost: string | null;
  readonly profit: string | null;
  readonly marginPct: string | null;
  readonly uncostedLines: number;
}
export interface ProfitTotals {
  readonly saleValue: string;
  readonly cost: string | null;
  readonly profit: string | null;
  readonly marginPct: string | null;
  readonly expenses: string | null;
  readonly netProfit: string | null;
  readonly uncostedLines: number;
}

/** The report's query string — also what Export sends (RPT-08). */
export const profitParams = (f: { group: ProfitGroup; dateFrom: string; dateTo: string; q: string }) => ({ group: f.group, date_from: f.dateFrom, date_to: f.dateTo, ordering: '-profit', ...(f.q.trim() ? { q: f.q.trim() } : {}), page: 1 });

export const getProfit = async (f: { group: ProfitGroup; dateFrom: string; dateTo: string; q: string }, signal?: AbortSignal): Promise<{ rows: ProfitRow[]; totals: ProfitTotals; hasAny: boolean | null }> => {
  const { data } = await api.get('/reports/profit', {
    signal,
    // Dev's default order: the most profit first.
    params: profitParams(f),
  });
  const meta = (data.meta ?? {}) as Wire;
  const t = (meta.totals ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map((r, i) => ({
      key: s(r.id) || `${i}`,
      name: sn(r.name),
      party: sn((r.party as Wire | null)?.name),
      saleValue: s(r.sale_value) || '0.00',
      cost: sn(r.cost),
      profit: sn(r.profit),
      marginPct: sn(r.margin_pct),
      uncostedLines: Number(r.uncosted_lines ?? 0),
    })),
    totals: { saleValue: s(t.sale_value) || '0.00', cost: sn(t.cost), profit: sn(t.profit), marginPct: sn(t.margin_pct), expenses: sn(t.expenses), netProfit: sn(t.net_profit), uncostedLines: Number(t.uncosted_lines ?? 0) },
    hasAny: typeof meta.has_any === 'boolean' ? meta.has_any : null,
  };
};
