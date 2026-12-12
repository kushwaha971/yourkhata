import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { appsPerBusiness } from '../../auth/api/authService';
import { bootstrapSession, signOut, switchBusiness, verifyOtp } from '../../auth/redux/authThunks';
import { entryDestination, type EntryDestination } from '../../auth/view-model/entryRoute';
import type { Session } from '../../auth/types';
import { APPS_ON_PHONE, appOf, PHONE_PLACE, WEB_HOME } from '../view-model/businessDisplay';

/**
 * Which place is open — Money Book, the Apps hub, or an app the phone does not
 * have yet — and what the hub needs to draw its rows.
 *
 * The place is decided ONCE per sign-in by the landing rule (owner, 18 Nov
 * 2026), as the web decides it once at the login redirect; after that it moves
 * only when the person moves it. A business switch changes the session, and
 * re-running the landing rule on it would throw them out of wherever they
 * just chose to go.
 */
export interface BusinessesState {
  readonly place: EntryDestination | null;
  /** For a web-only place: which business and app it is, to say so by name. */
  readonly webApp: { readonly name: string; readonly app: string } | null;
  readonly apps: Readonly<Record<string, readonly string[]>>;
  readonly appsStatus: 'idle' | 'loading' | 'loaded' | 'failed';
  readonly switchingId: string | null;
}

const initialState: BusinessesState = { place: null, webApp: null, apps: {}, appsStatus: 'idle', switchingId: null };

export const fetchBusinessApps = createAsyncThunk<Readonly<Record<string, readonly string[]>>, void, { rejectValue: ApiError }>(
  'businesses/apps',
  async (_, { signal, rejectWithValue }) => {
    try {
      return await appsPerBusiness(signal);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

const landed = (session: Session | null): EntryDestination | null =>
  session ? entryDestination(session.landing, session.tenants) : null;

const businessesSlice = createSlice({
  name: 'businesses',
  initialState,
  reducers: {
    /** An app the phone does not have, opened for a business already open: named, as after a switch. */
    openedOnWeb: (state, action: PayloadAction<{ path: string; name: string; app: string }>) => {
      state.place = { screen: 'web', path: action.payload.path };
      state.webApp = { name: action.payload.name, app: action.payload.app };
    },
    placeChanged: (state, action: PayloadAction<EntryDestination>) => {
      state.place = action.payload;
      if (action.payload.screen !== 'web') state.webApp = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapSession.fulfilled, (state, action) => {
        state.place = landed(action.payload);
      })
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.place = landed(action.payload);
      })
      .addCase(fetchBusinessApps.pending, (state) => {
        state.appsStatus = 'loading';
      })
      .addCase(fetchBusinessApps.fulfilled, (state, action) => {
        state.apps = action.payload as Record<string, string[]>;
        state.appsStatus = 'loaded';
      })
      .addCase(fetchBusinessApps.rejected, (state) => {
        state.appsStatus = 'failed';
      })
      .addCase(switchBusiness.pending, (state, action) => {
        state.switchingId = action.meta.arg.tenantId;
      })
      .addCase(switchBusiness.rejected, (state) => {
        state.switchingId = null;
      })
      // Opened: its app, if the phone has it, else the honest website screen.
      .addCase(switchBusiness.fulfilled, (state, action) => {
        state.switchingId = null;
        const tenant = action.payload.tenants.find((t) => t.id === action.meta.arg.tenantId);
        if (!tenant) return;
        const app = action.meta.arg.app ?? appOf(tenant, state.apps[tenant.id]);
        if (APPS_ON_PHONE.has(app)) state.place = { screen: PHONE_PLACE[app] };
        else {
          state.place = { screen: 'web', path: WEB_HOME[app] ?? WEB_HOME.shop };
          state.webApp = { name: tenant.name, app };
        }
      })
      .addCase(signOut.fulfilled, () => initialState);
  },
});

export const { openedOnWeb, placeChanged } = businessesSlice.actions;
export default businessesSlice.reducer;
export const selectBusinesses = (state: RootState): BusinessesState => state.businesses;
