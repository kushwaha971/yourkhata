import { api } from '../../../api/client';
import { API_BASE_URL } from '../../../config/env';

/** Dev's `accountDataService.ts`: the business's data downloads and its deletion. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));
const sn = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export interface DataExport {
  readonly id: string;
  readonly status: string;
  readonly requestedAt: string;
  readonly expiresAt: string | null;
  readonly sizeBytes: number | null;
  readonly rows: number;
  readonly downloadUrl: string | null;
}
export interface Deletion {
  readonly status: string;
  readonly scheduledFor: string | null;
  readonly coolOffDays: number;
  readonly exportFresh: boolean;
  readonly businessName: string;
}

/** Dev's `absoluteFileUrl`: a server path on the API's own origin. */
const absolute = (p: string): string => (/^https?:\/\//.test(p) ? p : `${API_BASE_URL.replace(/\/api\/v1$/, '')}${p}`);
const toExport = (r: Wire): DataExport => ({
  id: s(r.id),
  status: s(r.status),
  requestedAt: s(r.requested_at),
  expiresAt: sn(r.expires_at),
  sizeBytes: r.size_bytes == null ? null : Number(r.size_bytes),
  rows: Object.values((r.row_counts ?? {}) as Record<string, number>).reduce((a, b) => a + (Number(b) || 0), 0),
  downloadUrl: r.download_url ? absolute(s(r.download_url)) : null,
});
const toDeletion = (r: Wire): Deletion => ({
  status: s(r.status),
  scheduledFor: sn(r.scheduled_for),
  coolOffDays: Number(r.cool_off_days ?? 30),
  exportFresh: Boolean(r.export_fresh),
  businessName: s(r.business_name),
});

export const listExports = async (signal?: AbortSignal): Promise<DataExport[]> => (((await api.get('/tenants/current/exports', { signal })).data.data ?? []) as Wire[]).map(toExport);
export const requestExport = async (): Promise<DataExport> => toExport((await api.post('/tenants/current/export')).data.data as Wire);
export const getDeletion = async (signal?: AbortSignal): Promise<Deletion> => toDeletion((await api.get('/tenants/current/deletion', { signal })).data.data as Wire);
export const requestDeleteCode = async (): Promise<{ challengeId: string; codeLength: number }> => {
  const d = (await api.post('/tenants/current/delete-code')).data.data as Wire;
  return { challengeId: s(d.challenge_id), codeLength: Number(d.code_length ?? 6) };
};
export const requestDeletion = async (input: { challengeId: string; code: string; confirmName: string; reason: string }): Promise<Deletion> =>
  toDeletion((await api.post('/tenants/current/delete-request', { challenge_id: input.challengeId, code: input.code, confirm_name: input.confirmName, reason: input.reason })).data.data as Wire);
export const cancelDeletion = async (): Promise<Deletion> => toDeletion((await api.post('/tenants/current/delete-cancel')).data.data as Wire);
