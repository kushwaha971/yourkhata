import { api } from '../../../api/client';

/** Dev's `serialService.ts`: one IMEI or serial, where it came from and where it went. */
type Party = { readonly name: string; readonly mobile: string | null };
export interface SerialFound {
  readonly serial: string;
  readonly status: 'in_stock' | 'sold' | 'returned';
  readonly item: { readonly id: string; readonly name: string };
  readonly returned: { readonly id: string; readonly number: string | null; readonly date: string } | null;
  readonly warrantyUntil: string | null;
  readonly sale: { readonly id: string; readonly number: string | null; readonly date: string; readonly customer: Party | null } | null;
  readonly purchase: { readonly id: string; readonly number: string | null; readonly date: string; readonly supplier: Party | null } | null;
}
export const findSerial = async (code: string): Promise<SerialFound> => {
  const r = (await api.get(`/serials/${encodeURIComponent(code)}`)).data.data;
  return { serial: r.serial, status: r.status, item: r.item, returned: r.returned ?? null, warrantyUntil: r.warranty_until ?? null, sale: r.sale ?? null, purchase: r.purchase ?? null };
};
