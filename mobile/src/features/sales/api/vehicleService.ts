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
