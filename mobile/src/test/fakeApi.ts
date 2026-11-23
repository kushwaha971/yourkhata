import { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';

import { api } from '../api/client';

/**
 * A fake server behind the REAL transport: the adapter is swapped, and every
 * interceptor (Bearer, X-Client, refresh-on-401) runs as in the app. No mock
 * library — axios's own adapter seam is enough (ADR-021).
 */
export interface FakeCall {
  readonly method: string;
  readonly url: string;
  readonly params?: Record<string, unknown>;
  readonly data: Record<string, unknown> | undefined;
  readonly headers: Record<string, unknown>;
}

export type FakeHandler = (call: FakeCall) => { status: number; body: unknown } | Promise<{ status: number; body: unknown }>;

export const calls: FakeCall[] = [];

export const installFakeApi = (handler: FakeHandler): void => {
  calls.length = 0;
  const adapter: AxiosAdapter = async (config: InternalAxiosRequestConfig) => {
    const call: FakeCall = {
      method: (config.method ?? 'get').toUpperCase(),
      url: config.url ?? '',
      params: config.params,
      data: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
      headers: AxiosHeaders.from(config.headers).toJSON(),
    };
    calls.push(call);
    const { status, body } = await handler(call);
    const response = { data: body, status, statusText: String(status), headers: {}, config };
    if (status >= 400) throw new AxiosError(`HTTP ${status}`, String(status), config, null, response);
    return response;
  };
  api.defaults.adapter = adapter;
};

/** The API's error envelope: `{"error": {code, message, details}}`. */
export const apiError = (status: number, code: string, details?: Record<string, unknown>) => ({
  status,
  body: { error: { code, message: code, ...(details ? { details } : {}) } },
});

export const ok = (data: unknown, meta?: unknown) => ({ status: 200, body: meta ? { data, meta } : { data } });
