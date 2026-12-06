import { api } from '../../../api/client';

/** Dev's `cafeOrderService.ts`: tokens, tables and advance orders still open at a café counter. */
export type CafeOrderKind = 'token' | 'table' | 'advance';
export type CafeOrderStatus = 'preparing' | 'ready' | 'served' | 'billed' | 'cancelled';
export type CafeOrderScope = 'open' | 'advance';
export const CAFE_MODES = ['cash', 'upi', 'bank', 'card'] as const;
export interface CafeOrderLine {
  readonly item_id: string;
  readonly name: string;
  readonly qty: string;
  readonly rate: string;
  readonly note: string;
}
export interface CafeOrder {
  readonly id: string;
  readonly kind: CafeOrderKind;
  readonly number: string;
  readonly party: { readonly id: string; readonly name: string; readonly mobile: string | null } | null;
  readonly lines: readonly CafeOrderLine[];
  readonly total: string;
  readonly status: CafeOrderStatus;
  readonly readyAt: string | null;
  readonly advance: string;
  readonly balance: string;
  readonly createdAt: string;
}
type Wire = Record<string, unknown>;
const toOrder = (w: Wire): CafeOrder => ({
  id: String(w.id), kind: w.kind as CafeOrderKind, number: String(w.number), party: (w.party as CafeOrder['party']) ?? null, lines: (w.lines as CafeOrderLine[]) ?? [],
  total: String(w.total ?? '0'), status: w.status as CafeOrderStatus, readyAt: (w.ready_at as string | null) ?? null, advance: String(w.advance ?? '0'),
  balance: String(w.balance ?? '0'), createdAt: String(w.created_at ?? ''),
});
export interface CafeOrderList {
  readonly rows: readonly CafeOrder[];
  readonly counts: { readonly open: number; readonly advance: number };
}
export const listCafeOrders = async (scope: CafeOrderScope, signal?: AbortSignal): Promise<CafeOrderList> => {
  const { data } = await api.get('/sales/cafe-orders', { params: { scope }, signal });
  return { rows: (data.data as Wire[]).map(toOrder), counts: data.meta?.counts ?? { open: 0, advance: 0 } };
};
export type CafeLineDraft = { readonly item_id: string; readonly qty: string; readonly rate?: string; readonly note?: string };
export interface CafeOrderDraft {
  readonly kind: CafeOrderKind;
  readonly table: string;
  readonly partyId: string;
  readonly lines: readonly CafeLineDraft[];
  readonly readyAt: string;
  readonly fulfil: 'pickup' | 'deliver';
  readonly advance: string;
  readonly advanceMode: string;
}
export const createCafeOrder = async (v: CafeOrderDraft, clientKey: string): Promise<CafeOrder> => {
  const advance = v.kind === 'advance';
  return toOrder((await api.post('/sales/cafe-orders', {
    client_key: clientKey, kind: v.kind, table: v.kind === 'table' ? v.table : '', party_id: v.partyId || null, lines: v.lines,
    ready_at: advance ? v.readyAt : null, fulfil: advance ? v.fulfil : '', advance: advance ? v.advance || '0' : '0', advance_mode: v.advanceMode,
  })).data.data);
};
export const updateCafeOrder = async (id: string, change: { status?: CafeOrderStatus; lines?: readonly CafeLineDraft[] }): Promise<CafeOrder> =>
  toOrder((await api.patch(`/sales/cafe-orders/${id}`, change)).data.data);
export const linesSummary = (lines: readonly CafeOrderLine[]): string => lines.map((l) => (Number(l.qty) === 1 ? l.name : `${l.name} × ${Number(l.qty)}`)).join(', ');
