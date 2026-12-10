import { api, AUTH_PATHS } from '../../../api/client';
import type { SessionTokens } from '../../../api/tokenStore';
import type { Landing, Session, SessionTenant } from '../types';

/**
 * The auth API, one function per endpoint, mapping wire shapes to the app's —
 * the same endpoints and bodies as the web's `authService.ts`. Because the
 * transport sends `X-Client: api`, `otp/verify` additionally returns the
 * tokens in the body (PLT-01 FR-4), which is how a native client holds a
 * session without cookies.
 */
type Wire = Readonly<Record<string, unknown>>;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export const toLanding = (raw: unknown): Landing | null => {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Wire;
  const tenantId = str(row.tenant_id);
  switch (row.kind) {
    case 'set_password':
    case 'choose_business':
    case 'invitation':
    case 'admin':
    case 'no_business':
      return { kind: row.kind };
    case 'business_setup':
      return { kind: 'business_setup', tenantId, step: Number(row.step) || 1 };
    case 'app':
      return {
        kind: 'app',
        tenantId,
        ...(typeof row.app === 'string' ? { app: row.app } : {}),
        ...(typeof row.path === 'string' && row.path.startsWith('/') ? { path: row.path } : {}),
      };
    default:
      return null;
  }
};

const toTenant = (row: Wire): SessionTenant => ({
  id: str(row.id),
  membershipId: str(row.membership_id),
  name: str(row.name),
  role: str(row.role),
  isDefault: row.is_default === true,
  primaryApp: str(row.primary_app),
  status: str(row.status) || 'active',
  tenantStatus: str(row.tenant_status) || 'active',
});

export const toSession = (data: Wire): Session => {
  const user = (data.user ?? {}) as Wire;
  return {
    userId: str(user.id),
    name: str(user.name) || str(user.full_name),
    mobile: str(user.mobile) || null,
    locale: user.locale === 'hi' ? 'hi' : 'en',
    isNew: user.is_new === true,
    activeTenantId: str(data.active_tenant_id) || null,
    tenants: ((data.tenants ?? []) as Wire[]).map(toTenant),
    business: (() => {
      const a = data.active_tenant as Wire | null | undefined;
      if (!a) return null;
      return { words: (a.words ?? {}) as Record<string, Record<string, string>>, features: Array.isArray(a.features) ? (a.features as string[]) : [], messages: (a.messages ?? {}) as Record<string, Record<string, string>> };
    })(),
    landing: toLanding(data.landing),
    permissions: Array.isArray(data.permissions) ? (data.permissions as string[]) : null,
    brandHex: brandHex((data.active_tenant as Wire | null | undefined)?.branding),
    modules: Array.isArray((data.active_tenant as Wire | null | undefined)?.enabled_modules) ? ((data.active_tenant as Wire).enabled_modules as string[]) : null,
  };
};

/** The website's `toSessionBranding` rule: an older server without `sources` keeps the default. */
const brandHex = (raw: unknown): string | null => {
  const b = (raw ?? null) as Wire | null;
  const sources = (b?.sources ?? null) as Wire | null;
  const hex = typeof b?.primary_hex === 'string' ? b.primary_hex : '';
  if (!sources || !/^#[0-9A-Fa-f]{6}$/.test(hex)) return null;
  return sources.primary_hex === 'tenant' || sources.primary_hex === 'partner' ? hex : null;
};

export interface OtpRequestResult {
  readonly challengeId: string;
  readonly retryAfter: number;
  readonly codeLength: number;
  readonly channel: 'whatsapp' | 'sms';
}

/** POST /auth/otp/request — identical for a known number and a new one (no enumeration). */
export const requestOtp = async (mobile: string, locale: string): Promise<OtpRequestResult> => {
  const { data } = await api.post(AUTH_PATHS.OTP_REQUEST, { mobile, locale });
  const body = data.data as Wire;
  const length = Number(body.code_length);
  return {
    challengeId: str(body.challenge_id),
    retryAfter: Number(body.retry_after) || 60,
    // Six digits unless the server says otherwise (owner, 14 Nov 2026).
    codeLength: length > 0 ? length : 6,
    channel: body.channel === 'whatsapp' ? 'whatsapp' : 'sms',
  };
};

/** POST /auth/otp/verify — the `/auth/me` body plus, for an API client, the tokens. */
export const verifyOtp = async (input: {
  challengeId: string;
  code: string;
  deviceLabel: string;
  locale: string;
}): Promise<{ session: Session; tokens: SessionTokens }> => {
  const { data } = await api.post(AUTH_PATHS.OTP_VERIFY, {
    challenge_id: input.challengeId,
    code: input.code,
    device_label: input.deviceLabel,
    locale: input.locale,
  });
  const body = data.data as Wire;
  return {
    session: toSession(body),
    tokens: { access: str(body.access_token), refresh: str(body.refresh_token) },
  };
};

/** GET /auth/me — the session a stored token still backs. */
export const getSession = async (): Promise<Session> => {
  const { data } = await api.get(AUTH_PATHS.ME);
  return toSession(data.data as Wire);
};

/** POST /auth/logout — revokes this device's session row on the server. */
export const logout = async (): Promise<void> => {
  await api.post(AUTH_PATHS.LOGOUT);
};

/**
 * POST /auth/switch-tenant — a new session for another business (PLT-04 FR-2).
 * It is a token operation: the server issues a fresh pair scoped to that
 * business, and the body is `/auth/me`'s for it.
 */
export const switchTenant = async (input: {
  tenantId: string;
  deviceLabel: string;
}): Promise<{ session: Session; tokens: SessionTokens }> => {
  const { data } = await api.post(AUTH_PATHS.SWITCH_TENANT, { tenant_id: input.tenantId, device_label: input.deviceLabel });
  const body = data.data as Wire;
  return {
    session: toSession(body),
    tokens: { access: str(body.access_token), refresh: str(body.refresh_token) },
  };
};

/**
 * GET /memberships/apps — for each business, the apps this person opens there.
 * Kept out of `/auth/me` on the server, whose budget is the first request of
 * every load, so the hub asks for it itself.
 */
export const appsPerBusiness = async (signal?: AbortSignal): Promise<Readonly<Record<string, readonly string[]>>> => {
  const { data } = await api.get(AUTH_PATHS.MEMBERSHIP_APPS, { signal });
  const rows = (data.data ?? []) as { tenant_id?: string; apps?: string[] }[];
  return Object.fromEntries(rows.map((row) => [str(row.tenant_id), row.apps ?? []]));
};

/**
 * PATCH /memberships/{id} `{ is_default: true, primary_app }` — dev's
 * setDefaultMembership: the business and app that open after sign-in. Only
 * `true` is sent; the server clears the previous default itself.
 */
export const setDefaultMembership = async (membershipId: string, primaryApp: string): Promise<void> => {
  await api.patch(`/memberships/${membershipId}`, { is_default: true, primary_app: primaryApp });
};

/**
 * PATCH /auth/me — the signed-in person's language, as dev's saveMyProfile.
 * Setting it only on the phone lasted until the next reload: the session
 * came back with the account's language and the app turned English again
 * mid-way through the Hindi emulator run (5 Dec).
 */
export const saveMyLocale = async (locale: 'en' | 'hi'): Promise<void> => {
  await api.patch('/auth/me', { locale });
};

/** PATCH /auth/me — the signed-in person's own name (dev's saveMyProfile). */
export const saveMyName = async (fullName: string): Promise<void> => {
  await api.patch('/auth/me', { full_name: fullName.trim() });
};

/** Dev's requestMobileChange: a WhatsApp code to the NEW number. */
export const requestMobileChange = async (mobile: string): Promise<{ challengeId: string; codeLength: number }> => {
  const d = (await api.post('/auth/me/mobile', { mobile })).data.data as Record<string, unknown>;
  return { challengeId: String(d.challenge_id), codeLength: typeof d.code_length === 'number' && d.code_length > 0 ? d.code_length : 6 };
};

/** Dev's confirmMobileChange: the code proves the new number; from now on it signs in. */
export const confirmMobileChange = async (challengeId: string, code: string): Promise<void> => {
  await api.post('/auth/me/mobile/confirm', { challenge_id: challengeId, code });
};
