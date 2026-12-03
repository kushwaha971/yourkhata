import { createAsyncThunk } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import { addEntry, addPerson, getPerson, getReport, listEntries, listOldDues, listPeople, listReminders } from '../api/moneybookService';
import type { NewEntry, PeoplePage, PeopleQuery } from '../types';

/**
 * The Money Book's thunks — one service call each, rejecting with the
 * server's `ApiError`. The signal is passed through, so a screen that
 * dispatches a newer search aborts the older one and a slow first answer
 * can never overwrite a fast second one.
 */
export const fetchPeople = createAsyncThunk<PeoplePage, PeopleQuery, { rejectValue: ApiError }>(
  'moneybook/people',
  async (query, { signal, rejectWithValue }) => {
    try {
      return await listPeople(query, signal);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

const run = <R, A>(type: string, call: (arg: A, signal: AbortSignal) => Promise<R>) =>
  createAsyncThunk<R, A, { rejectValue: ApiError }>(type, async (arg, { signal, rejectWithValue }) => {
    try {
      return await call(arg, signal);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  });

/** A person and their first page of entries, together, for the person's page. */
export const fetchPersonBook = run('moneybook/personBook', async (id: string, signal) => {
  const [person, entries] = await Promise.all([getPerson(id, signal), listEntries(id, 1, signal)]);
  return { person, entries };
});

export const createPerson = run('moneybook/addPerson', (input: { name: string; mobile: string }) => addPerson(input));

export const createEntry = run('moneybook/addEntry', (input: NewEntry) => addEntry(input));

export const fetchReport = run('moneybook/report', (range: { from: string; to: string }, signal) => getReport(range, signal));

/** Old dues in two bands: over `days` and over twice that, as the Old dues tab shows them. */
export const fetchOldDues = run('moneybook/oldDues', async (days: number, signal) => {
  const [recent, older] = await Promise.all([listOldDues(days, signal), listOldDues(days * 2, signal)]);
  return { days, overDays: recent.rows, overDouble: older.rows };
});

export const fetchReminders = run('moneybook/reminders', async (_: void, signal) => {
  const [owing, logs] = await Promise.all([listPeople({ balance: 'get', sort: 'amount', pageSize: 100 }, signal), listReminders(signal)]);
  return { owing: owing.rows, logs };
});
