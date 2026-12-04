import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { signOut, switchBusiness } from '../../auth/redux/authThunks';
import { getHome } from '../api/businessService';
import type { HomeData } from '../types';

/**
 * The Business app's Home. A switch to another business empties it: the
 * figures belong to the business they were read in, and one shop's sales
 * under another shop's name is the one thing this screen must never show.
 */
export interface BusinessState {
  readonly home: HomeData | null;
  readonly homeStatus: 'idle' | 'loading' | 'loaded' | 'failed';
  readonly homeError: ApiError | null;
}

const initialState: BusinessState = { home: null, homeStatus: 'idle', homeError: null };

export const fetchHome = createAsyncThunk<HomeData, { refresh?: boolean } | undefined, { rejectValue: ApiError }>(
  'business/home',
  async (arg, { signal, rejectWithValue }) => {
    try {
      return await getHome(arg ?? {}, signal);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

const businessSlice = createSlice({
  name: 'business',
  initialState,
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchHome.pending, (state) => {
        state.homeStatus = 'loading';
        state.homeError = null;
      })
      .addCase(fetchHome.fulfilled, (state, action) => ({ ...state, home: action.payload, homeStatus: 'loaded' as const }))
      .addCase(fetchHome.rejected, (state, action) => {
        if (action.meta.aborted) return;
        state.homeStatus = 'failed';
        state.homeError = action.payload ?? null;
      })
      .addCase(switchBusiness.fulfilled, () => initialState)
      .addCase(signOut.fulfilled, () => initialState);
  },
});

export default businessSlice.reducer;
export const selectBusiness = (state: RootState): BusinessState => state.business;
