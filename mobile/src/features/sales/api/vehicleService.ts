import { api } from '../../../api/client';

/** Dev's `vehicleService.ts`: every bill by vehicle number, for an auto-parts shop. */
export interface VehicleRow {
  readonly number: string;
  readonly model: string | null;
  readonly owner: string | null;
  readonly mechanic: string | null;
  readonly bills: number;
  readonly spent: string;
  readonly last_bill: string;
}
export interface VehicleBill {
  readonly id: string;
  readonly number: string;
  readonly date: string;
  readonly parts: string;
  readonly mechanic: string | null;
  readonly total: string;
}
export interface VehicleDetail {
  readonly number: string;
  readonly model: string | null;
  readonly owner: string | null;
  readonly owner_id: string | null;
  readonly mechanic: string | null;
  readonly garage: { readonly id: string; readonly name: string; readonly due: string } | null;
  readonly bills: number;
  readonly spent: string;
  readonly since: string;
  readonly last_oil: { readonly date: string; readonly item: string } | null;
  readonly bill_rows: readonly VehicleBill[];
}
export const listVehicles = async (q: string, signal?: AbortSignal): Promise<readonly VehicleRow[]> => (await api.get('/sales/vehicles', { signal, params: { q } })).data.data.vehicles;
export const getVehicle = async (number: string, signal?: AbortSignal): Promise<VehicleDetail> => (await api.get(`/sales/vehicles/${encodeURIComponent(number)}`, { signal })).data.data;

/** Dev's `FitPart`: an item whose "Fits vehicles" holds the make and model (G8). */
export interface FitPart {
  readonly id: string;
  readonly name: string;
  readonly sku: string | null;
  readonly rack: string | null;
  readonly part_numbers: readonly string[];
  readonly selling_price: string;
  readonly on_hand: string | null;
  readonly stock_status: 'ok' | 'low' | 'out' | null;
  readonly track_stock: boolean;
  readonly category: { readonly id: string; readonly name: string } | null;
}
/** Dev's `listFittingParts`: `/items?fits=…&q=…&fits_year=…`, a hundred, by name. */
export const listFittingParts = async (params: { fits: string; q?: string; fits_year?: string }, signal?: AbortSignal): Promise<readonly FitPart[]> =>
  ((await api.get('/items', { signal, params: { ...params, q: params.q || undefined, page_size: 100, ordering: 'name' } })).data.data ?? []) as FitPart[];
