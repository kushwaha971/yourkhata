import { createSlice, type Draft, type PayloadAction } from '@reduxjs/toolkit';

import type { ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { sessionExpired } from '../../auth/redux/authSlice';
import { signOut } from '../../auth/redux/authThunks';
import type { BalanceFilter, Entry, PeoplePage, PeopleSort, Person, ReminderLog, ReportPage } from '../types';

import { changeEntry, createEntry, editPerson, setPersonPromise, createPerson, fetchOldDues, fetchPeople, fetchPersonBook, fetchReminders, fetchReport, takeBackEntry } from './moneybookThunks';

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
  /** The person whose page is open, their entries newest first, and that page's status. */
  /** Set by a save elsewhere; the People list refetches in place when it sees it. */
  readonly peopleStale: boolean;
  readonly person: Person | null;
  readonly entries: Entry[];
  readonly entriesTotal: number;
  /** The person page's Show removed switch. */
  readonly showRemoved: boolean;
  readonly personStatus: RequestStatus;
  readonly report: ReportPage | null;
  readonly reportStatus: RequestStatus;
  readonly oldDues: { readonly days: number; readonly overDays: Person[]; readonly overDouble: Person[] } | null;
  readonly oldDuesStatus: RequestStatus;
  readonly reminders: { readonly owing: Person[]; readonly logs: ReminderLog[] } | null;
  readonly remindersStatus: RequestStatus;
}

/** After a remove or change: the person as the server left them; the page refetches the entries, since every "balance after" moved. */
const personMoved = (state: Draft<MoneyBookState>, person: Person): void => {
  if (state.person?.id === person.id) state.person = person;
  state.peopleStale = true;
  state.report = null;
  state.oldDues = null;
  state.reminders = null;
};

const initialState: MoneyBookState = {
  people: null,
  peopleStatus: 'idle',
  peopleError: null,
  refreshing: false,
  query: { q: '', balance: 'all', sort: 'last_entry' },
  peopleStale: false,
  person: null,
  entries: [],
  entriesTotal: 0,
  showRemoved: false,
  personStatus: 'idle',
  report: null,
  reportStatus: 'idle',
  oldDues: null,
  oldDuesStatus: 'idle',
  reminders: null,
  remindersStatus: 'idle',
};

const moneybookSlice = createSlice({
  name: 'moneybook',
  initialState,
  reducers: {
    showRemovedSet(state, action: PayloadAction<boolean>) {
      state.showRemoved = action.payload;
    },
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
        state.peopleStale = false;
        state.refreshing = false;
      })
      .addCase(fetchPeople.rejected, (state, action) => {
        // A superseded search is not a failure; the newer request owns the status.
        if (action.meta.aborted) return;
        state.peopleStatus = 'failed';
        state.peopleError = action.payload ?? null;
        state.refreshing = false;
      })
      .addCase(fetchPersonBook.pending, (state, action) => {
        // Another person's page must not flash the last person's entries.
        if (state.person?.id !== action.meta.arg) {
          state.person = null;
          state.entries = [];
        }
        state.personStatus = 'loading';
      })
      .addCase(fetchPersonBook.fulfilled, (state, action) => {
        state.person = action.payload.person;
        state.entries = action.payload.entries.rows;
        state.entriesTotal = action.payload.entries.total;
        state.personStatus = 'succeeded';
      })
      .addCase(fetchPersonBook.rejected, (state, action) => {
        if (!action.meta.aborted) state.personStatus = 'failed';
      })
      .addCase(takeBackEntry.fulfilled, (state, action) => personMoved(state, action.payload))
      .addCase(changeEntry.fulfilled, (state, action) => personMoved(state, action.payload))
      .addCase(setPersonPromise.fulfilled, (state, action) => {
        if (state.person?.id === action.payload.id) state.person = action.payload;
        state.peopleStale = true;
        state.reminders = null;
      })
      .addCase(editPerson.fulfilled, (state, action) => {
        if (state.person?.id === action.payload.id) state.person = action.payload;
        state.peopleStale = true;
        state.reminders = null;
        state.oldDues = null;
      })
      .addCase(createPerson.fulfilled, (state) => {
        state.peopleStale = true;
      })
      .addCase(createEntry.fulfilled, (state, action) => {
        const { entry, person } = action.payload;
        if (state.person?.id === person.id) {
          state.person = person;
          state.entries = [entry, ...state.entries];
          state.entriesTotal += 1;
        }
        // The list's totals and row moved; it refetches in place.
        state.peopleStale = true;
        state.report = null;
        state.oldDues = null;
        state.reminders = null;
      })
      .addCase(fetchReport.pending, (state) => {
        state.reportStatus = 'loading';
      })
      .addCase(fetchReport.fulfilled, (state, action) => {
        state.report = action.payload;
        state.reportStatus = 'succeeded';
      })
      .addCase(fetchReport.rejected, (state, action) => {
        if (!action.meta.aborted) state.reportStatus = 'failed';
      })
      .addCase(fetchOldDues.pending, (state) => {
        state.oldDuesStatus = 'loading';
      })
      .addCase(fetchOldDues.fulfilled, (state, action) => {
        state.oldDues = action.payload;
        state.oldDuesStatus = 'succeeded';
      })
      .addCase(fetchOldDues.rejected, (state, action) => {
        if (!action.meta.aborted) state.oldDuesStatus = 'failed';
      })
      .addCase(fetchReminders.pending, (state) => {
        state.remindersStatus = 'loading';
      })
      .addCase(fetchReminders.fulfilled, (state, action) => {
        state.reminders = action.payload;
        state.remindersStatus = 'succeeded';
      })
      .addCase(fetchReminders.rejected, (state, action) => {
        if (!action.meta.aborted) state.remindersStatus = 'failed';
      })
      // One person's book must never be on screen for the next person on this phone.
      .addCase(signOut.fulfilled, () => initialState)
      .addCase(sessionExpired, () => initialState);
  },
});

export const { setQuery, refreshStarted, showRemovedSet } = moneybookSlice.actions;
export default moneybookSlice.reducer;

export const selectMoneyBook = (state: RootState): MoneyBookState => state.moneybook;
