import { api } from '../../../api/client';

/** Dev's `phoneOrderService.ts`: lists a customer phoned in or sent on WhatsApp — pack, bill, deliver. */
export type PhoneOrderStatus = 'to_pack' | 'out' | 'delivered' | 'cancelled';
export type PhoneOrderStage = 'to_pack' | 'out' | 'delivered';
export type PhoneOrderPay = 'udhaar' | 'upi' | 'cash';
export type PhoneOrderFulfil = 'home' | 'pickup';
export const PAYS: readonly PhoneOrderPay[] = ['udhaar', 'upi', 'cash'];
/** Dev's HOURS: 8 am to 9 pm. */
export const HOURS = Array.from({ length: 14 }, (_, i) => String(i + 8).padStart(2, '0'));
export const hourLabel = (h: string): string => {
  const n = Number(h);
  return `${n % 12 === 0 ? 12 : n % 12} ${n < 12 ? 'am' : 'pm'}`;
};
export interface PhoneOrderLine {
  readonly item_id: string;
  readonly name: string;
  readonly qty: string;
  readonly rate: string;
}
export interface PhoneOrder {
  readonly id: string;
  readonly number: string;
  readonly party: { readonly id: string; readonly name: string; readonly mobile: string | null };
  readonly lines: readonly PhoneOrderLine[];
  readonly total: string;
  readonly status: PhoneOrderStatus;
  readonly deliverBy: string | null;
  readonly fulfil: PhoneOrderFulfil;
  readonly pay: PhoneOrderPay;
  readonly invoiceId: string | null;
}
type Wire = Record<string, unknown>;
const toOrder = (w: Wire): PhoneOrder => ({
  id: String(w.id), number: String(w.number), party: w.party as PhoneOrder['party'], lines: (w.lines as PhoneOrderLine[]) ?? [], total: String(w.total ?? '0'),
  status: w.status as PhoneOrderStatus, deliverBy: (w.deliver_by as string | null) ?? null, fulfil: w.fulfil as PhoneOrderFulfil, pay: w.pay as PhoneOrderPay,
  invoiceId: (w.invoice_id as string | null) ?? null,
});
export interface PhoneOrderList {
  readonly rows: readonly PhoneOrder[];
  readonly counts: { readonly to_pack: number; readonly out: number; readonly delivered: number };
}
export const listPhoneOrders = async (f: { q: string; stage: PhoneOrderStage }, signal?: AbortSignal): Promise<PhoneOrderList> => {
  const { data } = await api.get('/sales/phone-orders', { params: { q: f.q || undefined, stage: f.stage }, signal });
  return { rows: (data.data as Wire[]).map(toOrder), counts: data.meta?.counts ?? { to_pack: 0, out: 0, delivered: 0 } };
};
export interface PhoneOrderDraft {
  readonly partyId: string;
  readonly lines: readonly { readonly item_id: string; readonly qty: string }[];
  readonly listText: string;
  readonly deliverBy: string;
  readonly fulfil: PhoneOrderFulfil;
  readonly pay: PhoneOrderPay;
}
export const createPhoneOrder = async (v: PhoneOrderDraft, clientKey: string): Promise<PhoneOrder> =>
  toOrder((await api.post('/sales/phone-orders', {
    client_key: clientKey, party_id: v.partyId || null, lines: v.lines, list_text: v.listText, deliver_by: v.deliverBy || null, fulfil: v.fulfil, pay: v.pay,
  })).data.data);
export const movePhoneOrder = async (id: string, status: PhoneOrderStatus): Promise<PhoneOrder> =>
  toOrder((await api.post(`/sales/phone-orders/${id}/status`, { status })).data.data);
export interface ReadList {
  readonly matched: readonly (PhoneOrderLine & { readonly from: string })[];
  readonly unmatched: readonly string[];
}
/** The server matches each piece of a pasted list to an item, and returns the pieces it could not. */
export const readPhoneList = async (text: string): Promise<ReadList> => (await api.post('/sales/phone-orders/read-list', { text })).data.data;
export const itemsSummary = (lines: readonly PhoneOrderLine[], items: (count: number) => string): string => {
  const names = lines.slice(0, 3).map((l) => l.name.toLowerCase());
  return `${items(lines.length)} · ${names.join(', ')}${lines.length > 3 ? '…' : ''}`;
};
export const orderText = (o: PhoneOrder, total: string): string => [o.number, ...o.lines.map((l) => `${l.name} × ${l.qty}`), total].join('\n');
