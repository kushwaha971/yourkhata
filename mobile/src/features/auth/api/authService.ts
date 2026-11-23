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
  name: str(row.name),
  isDefault: row.is_default === true,
  primaryApp: str(row.primary_app),
  status: str(row.status) || 'active',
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
    landing: toLanding(data.landing),
  };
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
