import { api } from '../../../api/client';
import { tokenStore } from '../../../api/tokenStore';
import { API_BASE_URL } from '../../../config/env';

/**
 * Dev's `customOrderService.ts` and `karigarService.ts`: a jeweller's made-
 * to-order pieces with their advance, and the gold given to each karigar,
 * received back and tagged.
 */
export const PURITIES = ['gold_24k', 'gold_22k', 'gold_18k', 'silver'] as const;
/** Dev's PURITY_SHORT: a purity as a row prints it. */
export const PURITY_SHORT: Readonly<Record<string, string>> = { gold_24k: '24K 999', gold_22k: '22K 916', gold_18k: '18K 750', silver: 'Silver 999', silver_925: 'Silver 925' };
export const ADVANCE_MODES = ['cash', 'upi', 'bank', 'cheque', 'card'] as const;

export type CustomOrderStatus = 'open' | 'ready' | 'delivered' | 'cancelled';
export interface CustomOrder {
  readonly id: string;
  readonly number: string;
  readonly party: { readonly id: string; readonly name: string; readonly mobile: string | null };
  readonly what: string;
  readonly approxWeightG: string | null;
  readonly purity: string;
  readonly deliverOn: string;
  readonly advance: string;
  readonly fixedRate: string | null;
  readonly status: CustomOrderStatus;
  readonly withKarigar: { readonly name: string; readonly issued_g: string | null } | null;
  readonly karigarId: string | null;
  /** The design photo's file id, or null. */
  readonly photoId: string | null;
}
type Wire = Record<string, unknown>;
const toOrder = (w: Wire): CustomOrder => ({
  id: String(w.id), number: String(w.number), party: w.party as CustomOrder['party'], what: String(w.what ?? ''),
  approxWeightG: (w.approx_weight_g as string | null) ?? null, purity: String(w.purity), deliverOn: String(w.deliver_on),
  advance: String(w.advance ?? '0'), fixedRate: (w.fixed_rate as string | null) ?? null, status: w.status as CustomOrderStatus,
  withKarigar: (w.with_karigar as CustomOrder['withKarigar']) ?? null, karigarId: (w.karigar_id as string | null) ?? null,
  photoId: (w.photo_id as string | null) ?? null,
});
export interface CustomOrderList {
  readonly rows: readonly CustomOrder[];
  readonly open: number;
  readonly advanceHeld: string;
}
export const listCustomOrders = async (f: { q: string; scope: 'open' | 'all'; karigar: string }, signal?: AbortSignal): Promise<CustomOrderList> => {
  const d = (await api.get('/sales/custom-orders', { params: { q: f.q, scope: f.scope, karigar: f.karigar || undefined }, signal })).data.data;
  return { rows: (d.rows as Wire[]).map(toOrder), open: Number(d.open ?? 0), advanceHeld: String(d.advance_held ?? '0') };
};
export interface CustomOrderValues {
  partyId: string;
  partyName: string;
  what: string;
  approxWeightG: string;
  purity: string;
  deliverOn: string;
  advance: string;
  advanceMode: string;
  fixRate: boolean;
  karigarId: string;
}
export const createCustomOrder = async (v: CustomOrderValues, clientKey: string): Promise<CustomOrder> =>
  toOrder((await api.post('/sales/custom-orders', {
    client_key: clientKey, party_id: v.partyId, what: v.what, approx_weight_g: v.approxWeightG, purity: v.purity, deliver_on: v.deliverOn,
    advance: v.advance, advance_mode: v.advanceMode, fix_rate: v.fixRate, karigar_id: v.karigarId || null,
  })).data.data);
export const updateCustomOrder = async (id: string, v: Pick<CustomOrderValues, 'what' | 'approxWeightG' | 'deliverOn' | 'karigarId'>): Promise<CustomOrder> =>
  toOrder((await api.patch(`/sales/custom-orders/${id}`, { what: v.what, approx_weight_g: v.approxWeightG, deliver_on: v.deliverOn, karigar_id: v.karigarId || null })).data.data);
export const moveCustomOrder = async (id: string, status: CustomOrderStatus): Promise<CustomOrder> =>
  toOrder((await api.post(`/sales/custom-orders/${id}/status`, { status })).data.data);

export interface Karigar {
  readonly id: string;
  readonly name: string;
  readonly wastage_limit_pct: string;
  readonly issued_g: string;
  readonly received_g: string;
  readonly with_g: string;
  readonly wastage_pct: string | null;
  readonly over_limit: boolean;
}
export interface KarigarLot {
  readonly id: string;
  readonly karigar: { readonly id: string; readonly name: string };
  readonly order_number: string | null;
  readonly purity: string;
  readonly issued_g: string;
  readonly issued_on: string;
  readonly received_g: string | null;
  readonly tagged_g: string;
  readonly tag_count: number;
  readonly last_item_id: string | null;
}
export interface KarigarList {
  readonly rows: readonly Karigar[];
  readonly open_lots: readonly KarigarLot[];
  readonly to_tag: readonly KarigarLot[];
  readonly gold_with_karigars: string;
}
export const listKarigars = async (signal?: AbortSignal): Promise<KarigarList> => (await api.get('/sales/karigars', { signal })).data.data;
export const addKarigar = async (name: string, wastageLimitPct: string): Promise<Karigar> =>
  (await api.post('/sales/karigars', { name, wastage_limit_pct: wastageLimitPct })).data.data;
export const updateKarigar = async (id: string, body: { name: string; wastage_limit_pct: string }): Promise<void> => {
  await api.patch(`/sales/karigars/${id}`, body);
};
export const issueGold = async (karigarId: string, body: { weight_g: string; purity: string; order_id: string | null; client_key: string }): Promise<KarigarLot> =>
  (await api.post(`/sales/karigars/${karigarId}/issue`, body)).data.data;
export const receiveGold = async (lotId: string, receivedG: string, moreToCome = false): Promise<KarigarLot> =>
  (await api.post(`/sales/karigar-lots/${lotId}/receive`, { received_g: receivedG, more_to_come: moreToCome })).data.data;
export const correctLot = async (lotId: string, body: { issued_g: string; purity: string; received_g?: string }): Promise<void> => {
  await api.patch(`/sales/karigar-lots/${lotId}`, body);
};
export const removeLot = async (lotId: string): Promise<void> => {
  await api.delete(`/sales/karigar-lots/${lotId}`);
};
export const finishLotTags = async (lotId: string): Promise<void> => {
  await api.post(`/sales/karigar-lots/${lotId}/tags-done`, {});
};

export interface OldGoldRow {
  readonly id: string;
  readonly taken_on: string;
  readonly customer: string | null;
  readonly bill_id: string;
  readonly bill_number: string | null;
  readonly purity: string;
  readonly weight_g: string;
  readonly less_pct: string;
  readonly value: string;
}
export interface OldGoldPage {
  readonly stock: readonly { purity: string; weight_g: string; value: string }[];
  readonly rows: readonly OldGoldRow[];
}
/** Dev's `getOldGold`: old gold taken in on bills, and what is held per purity. */
export const getOldGold = async (signal?: AbortSignal): Promise<OldGoldPage> => (await api.get('/sales/old-gold', { signal })).data.data;

/** Dev's G3c `makeLotTag`: one piece from gold received back, tagged under an item; labour per g goes into its cost. */
export interface TagValues {
  tagNo: string;
  purity: string;
  grossG: string;
  stoneG: string;
  netG: string;
  makingType: 'pct' | 'per_g';
  makingValue: string;
  wastagePct: string;
  huid: string;
}
export const makeLotTag = async (lotId: string, body: { item_id: string; labour_per_g: string; tag: TagValues }): Promise<void> => {
  const v = body.tag;
  await api.post(`/sales/karigar-lots/${lotId}/tags`, {
    item_id: body.item_id,
    labour_per_g: body.labour_per_g.trim(),
    // Dev's toTagBody: blanks as empty; the server works net out from gross − stone.
    tag: { tag_no: v.tagNo.trim(), purity: v.purity, gross_g: v.grossG.trim(), stone_g: v.stoneG.trim(), net_g: v.netG.trim(), making_type: v.makingType, making_value: v.makingValue.trim(), wastage_pct: v.wastagePct.trim(), huid: v.huid.trim() },
  });
};

/** POST /sales/custom-orders/{id}/photo, multipart `photo` (dev's `uploadOrderPhoto`; ADR-065 picks it). */
export const uploadOrderPhoto = async (id: string, photo: { uri: string; name: string; type: string }): Promise<void> => {
  const body = new FormData();
  body.append('photo', photo as unknown as Blob);
  await api.post(`/sales/custom-orders/${id}/photo`, body, { headers: { 'Content-Type': 'multipart/form-data' } });
};

/** An <Image> source for a stored file; `/files/{id}` wants the same bearer token as every request. */
export const fileImage = (id: string): { uri: string; headers: Record<string, string> } => {
  const access = tokenStore.current()?.access;
  return { uri: `${API_BASE_URL}/files/${id}`, headers: access ? { Authorization: `Bearer ${access}` } : {} };
};
