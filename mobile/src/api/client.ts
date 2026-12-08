import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';

import { API_BASE_URL, REQUEST_TIMEOUT_MS } from '../config/env';

import { tokenStore, type SessionTokens } from './tokenStore';

/**
 * The one transport, as `frontend/src/api/AxiosInstances.ts` is for the web.
 *
 * A native client is what the server already calls an API client (PLT-01
 * FR-4): it sends `X-Client: api`, so sign-in and refresh return the tokens
 * in the body, and it presents `Authorization: Bearer …`, which the server's
 * `CookieOrBearerJWTAuthentication` accepts and exempts from CSRF because no
 * cookie drives it. No new endpoint and no new token mode were needed.
 *
 * An expired access token is refreshed ONCE, for every request that saw the
 * 401 at the same moment (single flight) — ten requests racing to refresh
 * would rotate the refresh token ten times and sign the phone out.
 */

export interface ApiError {
  readonly status: number;
  /** The server's `error.code`, or `network` / `timeout` for a request that never answered. */
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

/**
 * The anonymous doors, as the web's `AUTH_FREE_PATHS` lists them: a 401 from
 * one of these is the answer ("that code is wrong"), not a stale token, and
 * refreshing on it would turn a refused code into a sign-out.
 */
export const AUTH_PATHS = {
  OTP_REQUEST: '/auth/otp/request',
  OTP_VERIFY: '/auth/otp/verify',
  REFRESH: '/auth/refresh',
  LOGOUT: '/auth/logout',
  ME: '/auth/me',
  SWITCH_TENANT: '/auth/switch-tenant',
  MEMBERSHIP_APPS: '/memberships/apps',
} as const;
const AUTH_FREE: readonly string[] = [AUTH_PATHS.OTP_REQUEST, AUTH_PATHS.OTP_VERIFY, AUTH_PATHS.REFRESH];

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

let onSessionExpired: () => void = () => undefined;

/** The store's hook into the transport: a refresh that fails ends the session. */
export const setSessionExpiredHandler = (handler: () => void): void => {
  onSessionExpired = handler;
};

const isApiError = (value: unknown): value is ApiError =>
  !!value &&
  typeof value === 'object' &&
  !axios.isAxiosError(value) &&
  typeof (value as ApiError).status === 'number' &&
  typeof (value as ApiError).code === 'string';

/** The first sentence in a `{field: [sentence]}` details tree, depth first. */
export const firstSentence = (details: unknown): string | null => {
  if (typeof details === 'string') return details.trim() || null;
  if (Array.isArray(details)) {
    for (const d of details) {
      const found = firstSentence(d);
      if (found) return found;
    }
    return null;
  }
  if (details && typeof details === 'object') {
    for (const v of Object.values(details)) {
      const found = firstSentence(v);
      if (found) return found;
    }
  }
  return null;
};

export const toApiError = (thrown: unknown): ApiError => {
  // The response interceptor already rejects with an ApiError; read it again
  // as an Axios error and it has no `response`, so every server answer would
  // come out as "no signal" — and a refused refresh would keep a dead session.
  if (isApiError(thrown)) return thrown;
  if (axios.isCancel(thrown)) return { status: 0, code: 'cancelled', message: '' };
  const err = thrown as AxiosError<{ error?: { code?: string; message?: string; details?: Record<string, unknown> } }>;
  if (!err.response) {
    return { status: 0, code: err.code === 'ECONNABORTED' ? 'timeout' : 'network', message: err.message ?? '' };
  }
  const body = err.response.data?.error;
  // A 400 says "Please check the highlighted fields." — but a phone screen that sent the
  // body itself has no field to highlight. Its first field sentence says what is wrong
  // ("Choose a saved customer or enter a name"), so that is the message (emulator, 8 Dec).
  const field = body?.code === 'validation_error' ? firstSentence(body.details) : null;
  return {
    status: err.response.status,
    code: body?.code ?? `http_${err.response.status}`,
    message: field ?? body?.message ?? '',
    ...(body?.details ? { details: body.details } : {}),
  };
};

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: REQUEST_TIMEOUT_MS,
  headers: { 'X-Client': 'api', Accept: 'application/json' },
});

api.interceptors.request.use((config) => {
  const tokens = tokenStore.current();
  if (tokens && !config.headers.Authorization) config.headers.Authorization = `Bearer ${tokens.access}`;
  return config;
});

/** What a refresh came to: new tokens, a session the server ended, or no answer at all. */
export type RefreshOutcome = SessionTokens | 'ended' | 'unreachable';

let refreshing: Promise<RefreshOutcome> | null = null;

/** POST /auth/refresh with the refresh token in the body (PLT-01 §14). */
export const refreshSession = (): Promise<RefreshOutcome> => {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const current = await tokenStore.load();
    if (!current) return 'ended';
    try {
      const { data } = await api.post(AUTH_PATHS.REFRESH, { refresh_token: current.refresh });
      const body = data.data as { access_token?: string; refresh_token?: string };
      if (!body.access_token || !body.refresh_token) return 'ended';
      const next = { access: body.access_token, refresh: body.refresh_token };
      await tokenStore.save(next);
      return next;
    } catch (thrown) {
      // Only an answer that says the session is gone ends it; no signal keeps it.
      return toApiError(thrown).status === 0 ? 'unreachable' : 'ended';
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
};

api.interceptors.response.use(undefined, async (thrown: unknown) => {
  const err = thrown as AxiosError;
  const config = err.config as RetriableConfig | undefined;
  const apiError = toApiError(thrown);
  const refreshable =
    apiError.status === 401 && !!config && !AUTH_FREE.some((path) => config.url?.startsWith(path));
  if (!refreshable || !config || config._retried || !tokenStore.current()) {
    return Promise.reject(apiError);
  }
  const next = await refreshSession();
  if (next === 'unreachable') return Promise.reject(apiError);
  if (next === 'ended') {
    await tokenStore.clear();
    onSessionExpired();
    return Promise.reject(apiError);
  }
  config._retried = true;
  config.headers.Authorization = `Bearer ${next.access}`;
  return api.request(config);
});
