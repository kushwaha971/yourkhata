import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { bootstrapSession, verifyOtp } from '../features/auth/redux/authThunks';
import type { Locale } from '../i18n/messages';

/**
 * App-wide preferences. The language follows the phone (Hindi phones open in
 * Hindi) until a signed-in person's own `locale` from the server says otherwise,
 * which is what the web does with the account's language.
 */
export interface AppState {
  readonly locale: Locale;
}

/** The phone's language, read through Hermes' Intl — no locale package needed. */
export const deviceLocale = (): Locale => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('hi') ? 'hi' : 'en';
  } catch {
    return 'en';
  }
};

const appSlice = createSlice({
  name: 'app',
  initialState: (): AppState => ({ locale: deviceLocale() }),
  reducers: {
    localeChanged: (state, action: PayloadAction<Locale>) => {
      state.locale = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapSession.fulfilled, (state, action) => {
        if (action.payload) state.locale = action.payload.locale;
      })
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.locale = action.payload.locale;
      });
  },
});

export const { localeChanged } = appSlice.actions;
export default appSlice.reducer;
