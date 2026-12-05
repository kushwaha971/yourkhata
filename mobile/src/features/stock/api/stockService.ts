import { api } from '../../../api/client';

/** Dev's `stockService.ts` reads for the phone: `/stock/summary` and `/stock/low`. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export type StockStatus = 'in' | 'low' | 'out' | 'negative';
export interface SummaryRow {
  readonly itemId: string;
  readonly name: string;
  readonly unitCode: string;
  readonly category: string | null;
  readonly onHand: string;
  readonly value: string | null;
  readonly status: 'ok' | 'low' | 'out';
}
export interface Summary {
  readonly rows: SummaryRow[];
  readonly total: number;
  readonly items: number;
  /** `null` when the member may not see costs (valuation_visible false). */
  readonly value: string | null;
  readonly hasAny: boolean | null;
}

export const getStockSummary = async (f: { q: string; status: StockStatus | ''; hideZero: boolean; page: number }, signal?: AbortSignal): Promise<Summary> => {
  const { data } = await api.get('/stock/summary', {
    signal,
    // Dev's defaults: name order, zero stock hidden (the server's own default, so only `false` is sent).
    params: { q: f.q.trim() || undefined, status: f.status || undefined, hide_zero: f.hideZero ? undefined : 'false', ordering: 'name', page: f.page, page_size: 25 },
  });
  const meta = (data.meta ?? {}) as Wire;
  const totals = (meta.totals ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map((r) => {
      const item = r.item as Wire;
      const cat = r.category as Wire | null;
      return { itemId: s(item.id), name: s(item.name), unitCode: s(item.unit_code), category: cat ? s(cat.name) : null, onHand: s(r.on_hand), value: r.value != null ? s(r.value) : null, status: (r.stock_status as SummaryRow['status']) ?? 'ok' };
    }),
    total: Number(meta.total ?? 0),
    items: Number(totals.items ?? 0),
    value: meta.valuation_visible === false || totals.value == null ? null : s(totals.value),
    hasAny: typeof meta.has_any === 'boolean' ? meta.has_any : null,
  };
};

export interface LowRow {
  readonly itemId: string;
  readonly name: string;
  readonly unitCode: string;
  readonly onHand: string;
  readonly reorderPoint: string | null;
  readonly status: 'low' | 'out';
  readonly lastPurchaseCost: string | null;
  readonly suggestedQty: string;
}
export const getLowStock = async (page: number, signal?: AbortSignal): Promise<{ rows: LowRow[]; total: number; low: number; out: number }> => {
  const { data } = await api.get('/stock/low', { signal, params: { page, page_size: 25 } });
  const meta = (data.meta ?? {}) as Wire;
  const totals = (meta.totals ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map((r) => {
      const item = r.item as Wire;
      return { itemId: s(item.id), name: s(item.name), unitCode: s(item.unit_code), onHand: s(r.on_hand), reorderPoint: r.reorder_point != null ? s(r.reorder_point) : null, status: r.stock_status === 'out' ? 'out' : 'low', lastPurchaseCost: r.last_purchase_cost != null ? s(r.last_purchase_cost) : null, suggestedQty: s(r.suggested_qty) };
    }),
    total: Number(meta.total ?? 0),
    low: Number(totals.low ?? 0),
    out: Number(totals.out ?? 0),
  };
};
