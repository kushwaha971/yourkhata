import { api } from '../../../api/client';

/** Dev's `shortBookService.ts`: medicines that ran out or were asked for, to order from each distributor. */
export type ShortBookReason = 'asked' | 'manual' | 'low';
export interface ShortBookRow {
  readonly item: { readonly id: string; readonly name: string; readonly unitCode: string; readonly salt: string | null };
  readonly reason: ShortBookReason;
  readonly askedCount: number;
  readonly onHand: string | null;
  readonly qty: string | null;
  readonly supplier: { readonly id: string; readonly name: string } | null;
  readonly lastRate: string | null;
}
export interface ShortBook {
  readonly rows: readonly ShortBookRow[];
  readonly counts: { readonly items: number; readonly distributors: number; readonly askedToday: number };
}
type RowWire = { item: { id: string; name: string; unit_code: string; salt: string | null }; reason: ShortBookReason; asked_count: number; on_hand: string | null; qty: string | null; supplier: { id: string; name: string } | null; last_rate: string | null };
export const getShortBook = async (signal?: AbortSignal): Promise<ShortBook> => {
  const { data } = await api.get('/stock/short-book', { signal });
  return {
    rows: (data.data as RowWire[]).map((r) => ({
      item: { id: r.item.id, name: r.item.name, unitCode: r.item.unit_code, salt: r.item.salt }, reason: r.reason, askedCount: r.asked_count,
      onHand: r.on_hand, qty: r.qty, supplier: r.supplier, lastRate: r.last_rate,
    })),
    counts: { items: data.meta?.counts?.items ?? 0, distributors: data.meta?.counts?.distributors ?? 0, askedToday: data.meta?.counts?.asked_today ?? 0 },
  };
};
export const addToShortBook = async (itemId: string, reason: 'asked' | 'manual' = 'asked'): Promise<number> =>
  (await api.post('/stock/short-book', { item_id: itemId, reason })).data.data.asked_count;
export const markShortBookOrdered = async (itemIds: readonly string[]): Promise<number> => (await api.post('/stock/short-book/ordered', { item_ids: itemIds })).data.data.closed;
/** Dev's makeOrders: one draft purchase order per distributor, at the last rate paid. */
export const createPurchaseOrder = async (partyId: string, lines: readonly { item_id: string; qty: string; unit_cost?: string }[]): Promise<void> => {
  await api.post('/purchases/orders', { party_id: partyId, lines });
};
