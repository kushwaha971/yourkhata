import { api } from '../../../api/client';

/** Dev's `stockCountService.ts`: one open count per business, its lines, a line's count, and Save. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export interface CountSummary {
  readonly id: string;
  readonly status: string;
  readonly startedAt: string;
  readonly counted: number;
  readonly differ: number;
  readonly itemsTotal: number;
  readonly valueChange: string | null;
}
export interface CountLine {
  readonly itemId: string;
  readonly name: string;
  readonly unitCode: string;
  readonly allowDecimal: boolean;
  readonly booksQty: string;
  readonly countedQty: string | null;
  readonly difference: string | null;
}

const toSummary = (w: Wire): CountSummary => ({
  id: s(w.id),
  status: s(w.status),
  startedAt: s(w.started_at),
  counted: Number(w.counted ?? 0),
  differ: Number(w.differ ?? 0),
  itemsTotal: Number(w.items_total ?? 0),
  valueChange: w.value_change == null ? null : s(w.value_change),
});

/** Opens the business's count, or returns the one already open (it survives a closed app). */
export const openCount = async (): Promise<CountSummary> => toSummary((await api.post('/stock-counts/open', {})).data.data as Wire);

export const getLines = async (id: string, q: string, signal?: AbortSignal): Promise<CountLine[]> => {
  const { data } = await api.get(`/stock-counts/${encodeURIComponent(id)}/lines`, { signal, params: { ...(q.trim() ? { q: q.trim() } : {}), page: 1, page_size: 50 } });
  return ((data.data ?? []) as Wire[]).map((r) => ({
    itemId: s(r.item_id),
    name: s(r.name),
    unitCode: s(r.unit_code),
    allowDecimal: Boolean(r.allow_decimal),
    booksQty: s(r.books_qty),
    countedQty: r.counted_qty == null ? null : s(r.counted_qty),
    difference: r.difference == null ? null : s(r.difference),
  }));
};

export const setLine = async (id: string, itemId: string, qty: string): Promise<CountSummary> =>
  toSummary((((await api.put(`/stock-counts/${encodeURIComponent(id)}/lines/${encodeURIComponent(itemId)}`, { qty })).data.data as Wire).summary ?? {}) as Wire);

export const saveCount = async (id: string): Promise<CountSummary> => toSummary((await api.post(`/stock-counts/${encodeURIComponent(id)}/save`, {})).data.data as Wire);
