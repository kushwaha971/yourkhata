import { apiError, calls, installFakeApi, ok } from '../test/fakeApi';

import { api, setSessionExpiredHandler } from './client';
import { tokenStore } from './tokenStore';

/**
 * The transport is where a native session lives or dies. Each case here is a
 * way a phone gets signed out wrongly, or stays signed in wrongly.
 */
describe('api client', () => {
  const expired = jest.fn();
  beforeEach(async () => {
    await tokenStore.save({ access: 'a1', refresh: 'r1' });
    expired.mockClear();
    setSessionExpiredHandler(expired);
  });

  it('declares itself an API client and presents the Bearer token', async () => {
    installFakeApi(() => ok({}));
    await api.get('/moneybook/people');
    expect(calls[0].headers['X-Client']).toBe('api');
    expect(calls[0].headers.Authorization).toBe('Bearer a1');
  });

  /** Ten requests racing to refresh would rotate the refresh token ten times. */
  it('refreshes once for every request that saw the 401 together, then retries each', async () => {
    installFakeApi(({ url, data, headers }) => {
      if (url === '/auth/refresh') {
        expect(data?.refresh_token).toBe('r1');
        return ok({ access_token: 'a2', refresh_token: 'r2' });
      }
      return headers.Authorization === 'Bearer a2' ? ok({ fine: true }) : apiError(401, 'token_not_valid');
    });
    const results = await Promise.all([api.get('/x'), api.get('/y'), api.get('/z')]);
    expect(results.every((r) => r.data.data.fine)).toBe(true);
    expect(calls.filter((c) => c.url === '/auth/refresh')).toHaveLength(1);
    expect(tokenStore.current()).toEqual({ access: 'a2', refresh: 'r2' });
    expect(expired).not.toHaveBeenCalled();
  });

  it('ends the session when the server refuses the refresh', async () => {
    installFakeApi(({ url }) => (url === '/auth/refresh' ? apiError(401, 'session_revoked') : apiError(401, 'token_not_valid')));
    await expect(api.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledTimes(1);
    expect(tokenStore.current()).toBeNull();
  });

  /** A merchant in a lift with no signal must not come out of it signed out. */
  it('keeps the session when the refresh gets no answer at all', async () => {
    installFakeApi(({ url }) => {
      if (url === '/auth/refresh') throw Object.assign(new Error('Network Error'), { isAxiosError: true });
      return apiError(401, 'token_not_valid');
    });
    await expect(api.get('/x')).rejects.toMatchObject({ status: 401 });
    expect(expired).not.toHaveBeenCalled();
    expect(tokenStore.current()).toEqual({ access: 'a1', refresh: 'r1' });
  });

  /** A refused code is the answer, not a stale token: refreshing on it would sign the person out. */
  it('never refreshes on a 401 from the sign-in doors', async () => {
    installFakeApi(() => apiError(401, 'otp_invalid'));
    await expect(api.post('/auth/otp/verify', {})).rejects.toMatchObject({ code: 'otp_invalid' });
    expect(calls.map((c) => c.url)).toEqual(['/auth/otp/verify']);
  });

  it('turns the error envelope into one ApiError shape', async () => {
    installFakeApi(() => apiError(429, 'throttled', { retry_after: 42 }));
    await expect(api.post('/auth/otp/request', {})).rejects.toEqual({
      status: 429,
      code: 'throttled',
      message: 'throttled',
      details: { retry_after: 42 },
    });
  });
});

/** The defect this caught: an ApiError read twice became `network`, hiding every server answer. */
describe('toApiError', () => {
  it('passes an ApiError through unchanged', () => {
    const { toApiError } = require('./client');
    const error = { status: 400, code: 'validation_error', message: 'x' };
    expect(toApiError(error)).toBe(error);
  });
});
