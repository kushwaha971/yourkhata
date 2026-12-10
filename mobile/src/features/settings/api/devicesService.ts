import { api } from '../../../api/client';

/** Dev's `sessionsService.ts`: the caller's own live devices, rename, log one out, log out everywhere. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export interface Device {
  readonly id: string;
  readonly label: string | null;
  readonly browser: string | null;
  readonly os: string | null;
  readonly tenantName: string | null;
  readonly lastUsedAt: string | null;
  readonly createdAt: string | null;
  readonly ipMasked: string | null;
  readonly isCurrent: boolean;
}

export const listDevices = async (signal?: AbortSignal): Promise<Device[]> => {
  const { data } = await api.get('/auth/sessions', { signal });
  return ((data.data ?? []) as Wire[]).map((r) => {
    const sum = (r.user_agent_summary ?? {}) as Wire;
    return { id: String(r.id), label: s(r.device_label), browser: s(sum.browser), os: s(sum.os), tenantName: s((r.tenant as Wire | null)?.name), lastUsedAt: s(r.last_used_at), createdAt: s(r.created_at), ipMasked: s(r.ip_masked), isCurrent: Boolean(r.is_current) };
  });
};
export const renameDevice = async (id: string, label: string): Promise<void> => {
  await api.patch(`/auth/sessions/${encodeURIComponent(id)}`, { device_label: label });
};
export const revokeDevice = async (id: string): Promise<void> => {
  await api.delete(`/auth/sessions/${encodeURIComponent(id)}`);
};
export const logoutEverywhere = async (): Promise<void> => {
  await api.post('/auth/logout?all=true');
};
