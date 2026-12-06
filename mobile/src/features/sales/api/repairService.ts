import { api } from '../../../api/client';

/** Dev's `repairService.ts`: phones left for repair, by stage, with the advance taken. */
export type RepairStage = 'open' | 'waiting' | 'ready' | 'delivered' | 'cancelled';
export type RepairListStage = 'open' | 'waiting' | 'ready' | 'delivered';
export const CAME_WITH = ['phone', 'back_cover', 'charger', 'sim', 'memory_card'] as const;
export type CameWith = (typeof CAME_WITH)[number];
export const ADVANCE_MODES = ['cash', 'upi', 'bank', 'card'] as const;
export interface RepairJob {
  readonly id: string;
  readonly number: string;
  readonly party: { readonly id: string; readonly name: string; readonly mobile: string | null } | null;
  readonly walkInMobile: string | null;
  readonly phoneModel: string;
  readonly imei: string | null;
  readonly fault: string;
  readonly cameWith: readonly CameWith[];
  readonly estimate: string;
  readonly readyBy: string;
  readonly daysLate: number;
  readonly advance: string;
  readonly status: RepairStage;
  readonly invoiceId: string | null;
}
type Wire = Record<string, unknown>;
const toJob = (w: Wire): RepairJob => ({
  id: String(w.id), number: String(w.number), party: (w.party as RepairJob['party']) ?? null, walkInMobile: (w.walk_in_mobile as string | null) ?? null,
  phoneModel: String(w.phone_model ?? ''), imei: (w.imei as string | null) ?? null, fault: String(w.fault ?? ''), cameWith: (w.came_with as CameWith[]) ?? [],
  estimate: String(w.estimate ?? '0'), readyBy: String(w.ready_by ?? ''), daysLate: Number(w.days_late ?? 0), advance: String(w.advance ?? '0'),
  status: w.status as RepairStage, invoiceId: (w.invoice_id as string | null) ?? null,
});
export interface RepairList {
  readonly rows: readonly RepairJob[];
  readonly counts: { readonly open: number; readonly waiting: number; readonly ready: number };
}
export const listRepairs = async (f: { q: string; stage: RepairListStage }, signal?: AbortSignal): Promise<RepairList> => {
  const { data } = await api.get('/sales/repairs', { params: { q: f.q || undefined, stage: f.stage }, signal });
  return { rows: (data.data as Wire[]).map(toJob), counts: data.meta?.counts ?? { open: 0, waiting: 0, ready: 0 } };
};
export interface RepairValues {
  partyId: string;
  walkInMobile: string;
  phoneModel: string;
  imei: string;
  fault: string;
  cameWith: CameWith[];
  estimate: string;
  readyBy: string;
  advance: string;
  advanceMode: string;
  lockNote: string;
}
export const createRepair = async (v: RepairValues, clientKey: string): Promise<RepairJob> =>
  toJob((await api.post('/sales/repairs', {
    client_key: clientKey, party_id: v.partyId || null, walk_in_mobile: v.partyId ? '' : v.walkInMobile, phone_model: v.phoneModel, imei: v.imei, fault: v.fault,
    came_with: v.cameWith, estimate: v.estimate || '0', ready_by: v.readyBy, advance: v.advance || '0', advance_mode: v.advanceMode, lock_note: v.lockNote,
  })).data.data);
export const moveRepair = async (id: string, status: RepairStage): Promise<RepairJob> => toJob((await api.post(`/sales/repairs/${id}/stage`, { status })).data.data);
export const REPAIR_FIELD: Readonly<Record<string, keyof RepairValues>> = {
  party_id: 'partyId', walk_in_mobile: 'walkInMobile', phone_model: 'phoneModel', imei: 'imei', fault: 'fault', estimate: 'estimate', ready_by: 'readyBy', advance: 'advance', advance_mode: 'advanceMode', lock_note: 'lockNote',
};
