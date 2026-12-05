import { createSlice } from '@reduxjs/toolkit';

import type { RootState } from '../../../store';
import type { OtpChallenge, Session } from '../types';

import { finishSetup, startBusiness } from '../../setup/redux/setupThunks';

import { bootstrapSession, requestOtp, signOut, switchBusiness, verifyOtp, refreshSession } from './authThunks';

/**
 * The session and the sign-in flow — the web's `authSlice`, holding what the
 * screens draw: where boot got to, the code that was sent, and a lockout.
 *
 * The resend clock and the lockout are the SERVER's (`retry_after`), kept as
 * absolute deadlines so a screen that re-mounts shows the right remainder.
 */
export type AuthStatus = 'booting' | 'bootFailed' | 'signedOut' | 'signedIn';

export interface AuthState {
  readonly status: AuthStatus;
  readonly session: Session | null;
  readonly otp: OtpChallenge | null;
  readonly busy: 'sending' | 'verifying' | null;
  /** Epoch ms a 429 lockout ends; `null` when there is none. */
  readonly throttledUntil: number | null;
}

const initialState: AuthState = {
  status: 'booting',
  session: null,
  otp: null,
  busy: null,
  throttledUntil: null,
};

const retryAfterMs = (details: Readonly<Record<string, unknown>> | undefined): number =>
  Math.max(1, Number(details?.retry_after) || 60) * 1000;

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    otpCleared: (state) => {
      state.otp = null;
      state.busy = null;
    },
    /** The transport's refresh failed: the server has ended this session. */
    sessionExpired: (state) => {
      state.status = 'signedOut';
      state.session = null;
      state.otp = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapSession.pending, (state) => {
        state.status = 'booting';
      })
      .addCase(bootstrapSession.fulfilled, (state, action) => {
        state.session = action.payload;
        state.status = action.payload ? 'signedIn' : 'signedOut';
      })
      .addCase(bootstrapSession.rejected, (state) => {
        state.status = 'bootFailed';
      })
      .addCase(requestOtp.pending, (state) => {
        state.busy = 'sending';
      })
      .addCase(requestOtp.fulfilled, (state, action) => {
        state.busy = null;
        state.throttledUntil = null;
        state.otp = {
          challengeId: action.payload.challengeId,
          mobile: action.payload.mobile,
          codeLength: action.payload.codeLength,
          channel: action.payload.channel,
          resendAt: Date.now() + action.payload.retryAfter * 1000,
        };
      })
      .addCase(requestOtp.rejected, (state, action) => {
        state.busy = null;
        if (action.payload?.status !== 429) return;
        const until = Date.now() + retryAfterMs(action.payload.details);
        // An early RESEND is refused with 429 too: it moves the resend clock,
        // it is not a lockout of the whole screen.
        if (state.otp) state.otp.resendAt = until;
        else state.throttledUntil = until;
      })
      .addCase(verifyOtp.pending, (state) => {
        state.busy = 'verifying';
      })
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.busy = null;
        state.otp = null;
        state.session = action.payload;
        state.status = 'signedIn';
      })
      .addCase(verifyOtp.rejected, (state, action) => {
        state.busy = null;
        if (action.payload?.status === 429) state.throttledUntil = Date.now() + retryAfterMs(action.payload.details);
      })
      // The new business's session replaces the old one; who is signed in does not change.
      .addCase(refreshSession.fulfilled, (state, action) => {
        state.session = action.payload;
      })
      .addCase(switchBusiness.fulfilled, (state, action) => {
        state.session = action.payload;
      })
      // Setting up a business opens it, and finishing it re-reads who is where.
      .addCase(startBusiness.fulfilled, (state, action) => {
        state.session = action.payload.session;
      })
      .addCase(finishSetup.fulfilled, (state, action) => {
        state.session = action.payload;
      })
      .addCase(signOut.fulfilled, () => ({ ...initialState, status: 'signedOut' }));
  },
});

export const { otpCleared, sessionExpired } = authSlice.actions;
export default authSlice.reducer;

export const selectAuth = (state: RootState): AuthState => state.auth;
