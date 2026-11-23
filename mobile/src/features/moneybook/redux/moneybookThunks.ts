import { createAsyncThunk } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import { listPeople } from '../api/moneybookService';
import type { PeoplePage, PeopleQuery } from '../types';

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
