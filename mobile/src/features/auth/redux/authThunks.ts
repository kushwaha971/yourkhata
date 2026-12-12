import { createAsyncThunk } from '@reduxjs/toolkit';
import { Platform } from 'react-native';

import { toApiError, type ApiError } from '../../../api/client';
import { tokenStore } from '../../../api/tokenStore';
import type { RootState } from '../../../store';
import * as authService from '../api/authService';
import type { Session } from '../types';

/**
 * The auth thunks — the web's `authThunk.ts` shape: each rejects with the
 * server's `ApiError` (never a thrown Axios object) so a screen reads one
 * error type everywhere.
 */

/** What the Devices screen will call this phone: the web derives it from the user agent. */
export const DEVICE_LABEL = Platform.OS === 'ios' ? 'iPhone app' : 'Android app';

/** India's ten digits, spaces and dashes dropped, as `+91…` — the E.164 the API speaks. */
export const toE164India = (digits: string): string => `+91${digits.replace(/[\s-]/g, '')}`;

/**
 * Re-read the session quietly after a setting changes what it carries (the
 * business's features and words) — dev's `fetchSession` after a save. No
 * loading state: the screen the merchant is on stays where it is.
 */
export const refreshSession = createAsyncThunk<Session, void, { rejectValue: ApiError }>('auth/refresh', async (_, { rejectWithValue }) => {
  try {
    return await authService.getSession();
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

/** Launch: a stored session the server still backs, or none. */
export const bootstrapSession = createAsyncThunk<Session | null, void, { rejectValue: ApiError }>(
  'auth/bootstrap',
  async (_, { rejectWithValue }) => {
    const tokens = await tokenStore.load();
    if (!tokens) return null;
    try {
      return await authService.getSession();
    } catch (thrown) {
      const error = toApiError(thrown);
      // Only the server saying "no" ends a stored session; no signal does not.
      if (error.status === 401) {
        await tokenStore.clear();
        return null;
      }
      return rejectWithValue(error);
    }
  }
);

export const requestOtp = createAsyncThunk<
  authService.OtpRequestResult & { mobile: string },
  { mobile: string },
  { rejectValue: ApiError; state: RootState }
>('auth/requestOtp', async ({ mobile }, { rejectWithValue, getState }) => {
  try {
    const result = await authService.requestOtp(mobile, getState().app.locale);
    return { ...result, mobile };
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

export const verifyOtp = createAsyncThunk<Session, { code: string }, { rejectValue: ApiError; state: RootState }>(
  'auth/verifyOtp',
  async ({ code }, { rejectWithValue, getState }) => {
    const { otp } = getState().auth;
    if (!otp) return rejectWithValue({ status: 0, code: 'no_challenge', message: '' });
    try {
      const { session, tokens } = await authService.verifyOtp({
        challengeId: otp.challengeId,
        code,
        deviceLabel: DEVICE_LABEL,
        locale: getState().app.locale,
      });
      await tokenStore.save(tokens);
      return session;
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

/** Sign out: the server revokes this device's session; the phone forgets it either way. */
export const signOut = createAsyncThunk('auth/signOut', async () => {
  try {
    await authService.logout();
  } catch {
    // No signal or an already-dead session: the local sign-out still happens.
  }
  await tokenStore.clear();
});

/**
 * Open another business: the server issues a new token pair scoped to it
 * (PLT-04 FR-2), so this is a token operation and lives with sign-in, as the
 * web keeps `switchTenant` in its `authService`. Class C, online-only: a
 * switch queued offline would open the wrong shop hours later.
 */
export const switchBusiness = createAsyncThunk<Session, { tenantId: string; /** Which of its apps to open (the Apps list); else its own. */ app?: string }, { rejectValue: ApiError }>(
  'auth/switchBusiness',
  async ({ tenantId }, { rejectWithValue }) => {
    try {
      const { session, tokens } = await authService.switchTenant({ tenantId, deviceLabel: DEVICE_LABEL });
      await tokenStore.save(tokens);
      return session;
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);
