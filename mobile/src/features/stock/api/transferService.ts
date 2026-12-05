import { api } from '../../../api/client';

/** Dev's `transferService.ts`: the business's places, stock in two of them, and a move between. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export interface Place {
  readonly id: string;
  readonly name: string;
  readonly isDefault: boolean;
}
export interface PlaceStock {
  readonly itemId: string;
  readonly name: string;
  readonly unitCode: string;
  readonly allowDecimal: boolean;
  readonly atFrom: string;
  readonly atTo: string;
}

export const listPlaces = async (signal?: AbortSignal): Promise<Place[]> =>
  (((await api.get('/locations', { signal })).data.data ?? []) as Wire[]).map((r) => ({ id: s(r.id), name: s(r.name), isDefault: Boolean(r.is_default) }));

export const addPlace = async (name: string): Promise<Place> => {
  const r = (await api.post('/locations', { name })).data.data as Wire;
  return { id: s(r.id), name: s(r.name), isDefault: Boolean(r.is_default) };
};

export const placeStock = async (from: string, to: string, itemIds: readonly string[], signal?: AbortSignal): Promise<PlaceStock[]> => {
  if (!itemIds.length) return [];
  const { data } = await api.get('/stock-transfers/stock', { signal, params: { from, to, ids: itemIds.join(','), page_size: 200 } });
  return ((data.data ?? []) as Wire[]).map((r) => ({ itemId: s(r.item_id), name: s(r.name), unitCode: s(r.unit_code), allowDecimal: Boolean(r.allow_decimal), atFrom: s(r.at_from), atTo: s(r.at_to) }));
};

export const postTransfer = async (body: { from_location_id: string; to_location_id: string; lines: { item_id: string; qty: string }[] }, key: string): Promise<{ id: string; number: string }> => {
  const r = (await api.post('/stock-transfers', body, { headers: { 'Idempotency-Key': key } })).data.data as Wire;
  return { id: s(r.id), number: s(r.number) };
};
