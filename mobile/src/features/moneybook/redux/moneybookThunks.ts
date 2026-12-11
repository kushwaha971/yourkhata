import { createAsyncThunk } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import { addEntry, addPerson, getPerson, getReport, listEntries, listOldDues, listPeople, listReminders, removeEntry, replaceEntry, setPromise, updatePerson } from '../api/moneybookService';
import type { EntriesPage, EntryKind, NewEntry, PeoplePage, PeopleQuery, Person } from '../types';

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
// Show removed is the page's switch (the website's `showRemoved`): the server sends removed rows only when asked.
export const fetchPersonBook = createAsyncThunk<
  { person: Person; entries: EntriesPage },
  string,
  { rejectValue: ApiError; state: { moneybook: { showRemoved: boolean } } }
>('moneybook/personBook', async (id, { signal, rejectWithValue, getState }) => {
  try {
    const removed = getState().moneybook.showRemoved;
    const [person, entries] = await Promise.all([getPerson(id, signal), listEntries(id, 1, signal, removed)]);
    return { person, entries };
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

export const takeBackEntry = run('moneybook/removeEntry', (input: { entryId: string; reason: string; key: string }) => removeEntry(input));

export const changeEntry = run(
  'moneybook/replaceEntry',
  (input: { entryId: string; kind: EntryKind; amount: string; note: string; entryDate: string; key: string }) => replaceEntry(input)
);

export const createPerson = run('moneybook/addPerson', (input: { name: string; mobile: string }) => addPerson(input));

export const createEntry = run('moneybook/addEntry', (input: NewEntry) => addEntry(input));

export const setPersonPromise = run('moneybook/setPromise', (input: { id: string; day: string | null }) => setPromise(input.id, input.day));
export const editPerson = run('moneybook/editPerson', (input: { id: string; name: string; mobile: string }) => updatePerson(input));

/** Everyone's report, or one person's (the website's `?person=`). */
export const fetchReport = run('moneybook/report', (range: { from: string; to: string; person?: string }, signal) => getReport(range, signal));

/**
 * Old dues in two bands: over the owner's own number of days (the server's
 * setting, `meta.days`, as on the website) and over twice that.
 */
export const fetchOldDues = run('moneybook/oldDues', async (_: void, signal) => {
  const recent = await listOldDues(undefined, signal);
  const older = await listOldDues(recent.days * 2, signal);
  return { days: recent.days, overDays: recent.rows, overDouble: older.rows };
});

export const fetchReminders = run('moneybook/reminders', async (_: void, signal) => {
  const [owing, logs] = await Promise.all([listPeople({ balance: 'get', sort: 'amount', pageSize: 100 }, signal), listReminders(signal)]);
  return { owing: owing.rows, logs };
});
