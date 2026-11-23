import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

import type { ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { sessionExpired } from '../../auth/redux/authSlice';
import { signOut } from '../../auth/redux/authThunks';
import type { BalanceFilter, PeoplePage, PeopleSort } from '../types';

import { fetchPeople } from './moneybookThunks';

/**
 * The Money Book's list state — the web's `moneybookSlice` for the People
 * screen: the page on screen, its status, and the query (search is the
 * screen's own until debounced; balance and sort live here so they survive
 * leaving and coming back).
 */
export type RequestStatus = 'idle' | 'loading' | 'succeeded' | 'failed';

export interface MoneyBookState {
  readonly people: PeoplePage | null;
  readonly peopleStatus: RequestStatus;
  readonly peopleError: ApiError | null;
  /** `true` while a pull-to-refresh is running, so the list shows its own spinner. */
  readonly refreshing: boolean;
  readonly query: { readonly q: string; readonly balance: BalanceFilter; readonly sort: PeopleSort };
}

const initialState: MoneyBookState = {
  people: null,
  peopleStatus: 'idle',
  peopleError: null,
  refreshing: false,
  query: { q: '', balance: 'all', sort: 'last_entry' },
};

const moneybookSlice = createSlice({
  name: 'moneybook',
  initialState,
  reducers: {
    setQuery(state, action: PayloadAction<Partial<MoneyBookState['query']>>) {
      state.query = { ...state.query, ...action.payload };
    },
    refreshStarted(state) {
      state.refreshing = true;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchPeople.pending, (state) => {
        state.peopleStatus = 'loading';
        state.peopleError = null;
      })
      .addCase(fetchPeople.fulfilled, (state, action) => {
        // "Show more" asks for the next page and keeps what is on screen.
        const more = (action.meta.arg.page ?? 1) > 1 && state.people;
        state.people = more
          ? { ...action.payload, rows: [...(state.people?.rows ?? []), ...action.payload.rows] }
          : action.payload;
        state.peopleStatus = 'succeeded';
        state.refreshing = false;
      })
      .addCase(fetchPeople.rejected, (state, action) => {
        // A superseded search is not a failure; the newer request owns the status.
        if (action.meta.aborted) return;
        state.peopleStatus = 'failed';
        state.peopleError = action.payload ?? null;
        state.refreshing = false;
      })
      // One person's book must never be on screen for the next person on this phone.
      .addCase(signOut.fulfilled, () => initialState)
      .addCase(sessionExpired, () => initialState);
  },
});

export const { setQuery, refreshStarted } = moneybookSlice.actions;
export default moneybookSlice.reducer;

export const selectMoneyBook = (state: RootState): MoneyBookState => state.moneybook;
