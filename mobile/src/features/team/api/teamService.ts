import { api } from '../../../api/client';
import { newKey } from '../../sales/api/salesService';

/**
 * Dev's `memberService.ts` and `roleService.ts` for the phone. A member is
 * added by mobile and signs in with a WhatsApp code (owner, 9 Oct 2026): no
 * email, no password. Every write carries an Idempotency-Key.
 */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export interface Member {
  readonly id: string;
  readonly fullName: string;
  readonly mobile: string | null;
  readonly role: string;
  readonly roleLabelId: string;
  readonly status: string;
}
export interface RoleOption {
  readonly code: string;
  readonly labelId: string;
}

const toMember = (w: Wire): Member => ({
  id: s(w.id),
  fullName: s(w.full_name),
  mobile: w.mobile ? s(w.mobile) : null,
  role: s(w.role),
  roleLabelId: s(w.role_label_id),
  status: s(w.status),
});

export const listMembers = async (signal?: AbortSignal): Promise<Member[]> => {
  const { data } = await api.get('/members', { signal, params: { page: 1, page_size: 100 } });
  return ((data.data ?? []) as Wire[]).map(toMember);
};

/** Dev's `assignableRoleOptions`: what the server says may be given, never the owner. */
export const listRoles = async (signal?: AbortSignal): Promise<RoleOption[]> => {
  const { data } = await api.get('/roles', { signal });
  return ((data.data ?? []) as Wire[]).filter((r) => r.assignable && r.code !== 'owner').map((r) => ({ code: s(r.code), labelId: s(r.label_id) }));
};

export const addMember = async (input: { fullName: string; mobile: string; role: string }, key: string): Promise<{ member: Member; mobile: string | null }> => {
  const { data } = await api.post('/members', { full_name: input.fullName.trim(), role: input.role, mobile: input.mobile }, { headers: { 'Idempotency-Key': key } });
  const d = data.data as Wire;
  return { member: toMember(d.member as Wire), mobile: d.mobile ? s(d.mobile) : null };
};

export const changeRole = async (id: string, role: string): Promise<void> => {
  await api.patch(`/members/${encodeURIComponent(id)}`, { role });
};

export const memberAction = async (id: string, action: 'block' | 'unblock' | 'remove'): Promise<void> => {
  await api.post(`/members/${encodeURIComponent(id)}/${action}`, undefined, { headers: { 'Idempotency-Key': newKey() } });
};
