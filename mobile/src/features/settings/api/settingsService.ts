import { api } from '../../../api/client';

/**
 * Dev's `settingsService.ts`: `/tenants/current/settings` read with its
 * ETag, and a section saved as the whole object merged with the change,
 * sent `If-Match` — a stale copy is 412 rather than a colleague's change
 * silently overwritten.
 */
export type SettingsValues = Readonly<Record<string, unknown>>;
export interface TenantSettings {
  readonly values: SettingsValues;
  readonly etag: string;
}

export const getSettings = async (signal?: AbortSignal): Promise<TenantSettings> => {
  const { data } = await api.get('/tenants/current/settings', { signal });
  return { values: (data.data.values ?? {}) as SettingsValues, etag: String(data.data.etag ?? '') };
};

export const saveSection = async (current: TenantSettings, patch: SettingsValues): Promise<TenantSettings> => {
  const { data } = await api.put('/tenants/current/settings', { values: { ...current.values, ...patch } }, { headers: { 'If-Match': current.etag } });
  return { values: (data.data.values ?? {}) as SettingsValues, etag: String(data.data.etag ?? '') };
};

export const isOn = (value: unknown): boolean => Boolean((value as { value?: boolean } | undefined)?.value);
