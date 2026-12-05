import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { signOut, switchBusiness } from '../../auth/redux/authThunks';
import { createBill, payBill } from '../../sales/redux/salesSlice';
import { getParty, listLines, listParties, postReceipt, saveParty, type PartyFormValues } from '../api/partyService';
import type { LedgerLine, PartyDetail, PartyPage, PartyQuery, PartyRow } from '../types';

/**
 * The Business app's parties: the list with its query, one open party and its
 * khata. A switch to another business empties all of it — one shop's
 * customers under another shop's name is the one thing this must never show.
 */
export const PARTY_PAGE = 25;

export interface PartiesState {
  readonly query: PartyQuery;
  readonly rows: PartyRow[];
  readonly page: PartyPage | null;
  readonly listStatus: 'idle' | 'loading' | 'loaded' | 'failed';
  readonly listError: ApiError | null;
  readonly stale: boolean;
  readonly party: PartyDetail | null;
  readonly lines: LedgerLine[];
  readonly nextCursor: string | null;
  readonly partyStatus: 'idle' | 'loading' | 'loaded' | 'failed';
}

const initialState: PartiesState = {
  query: { q: '', type: 'customer', balance: 'all', sort: 'recent' },
  rows: [],
  page: null,
  listStatus: 'idle',
  listError: null,
  stale: false,
  party: null,
  lines: [],
  nextCursor: null,
  partyStatus: 'idle',
};

export const fetchParties = createAsyncThunk<PartyPage, { page: number }, { state: RootState; rejectValue: ApiError }>(
  'parties/list',
  async ({ page }, { getState, signal, rejectWithValue }) => {
    try {
      return await listParties({ ...getState().parties.query, page, pageSize: PARTY_PAGE }, signal);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

export const fetchParty = createAsyncThunk<{ party: PartyDetail; lines: LedgerLine[]; nextCursor: string | null }, { id: string }, { rejectValue: ApiError }>(
  'parties/one',
  async ({ id }, { signal, rejectWithValue }) => {
    try {
      const [party, page] = await Promise.all([getParty(id, signal), listLines(id, null, signal)]);
      return { party, lines: page.lines, nextCursor: page.nextCursor };
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

export const fetchMoreLines = createAsyncThunk<{ lines: LedgerLine[]; nextCursor: string | null }, { id: string; cursor: string }, { rejectValue: ApiError }>(
  'parties/moreLines',
  async ({ id, cursor }, { rejectWithValue }) => {
    try {
      const page = await listLines(id, cursor);
      return { lines: page.lines, nextCursor: page.nextCursor };
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

/** Got money on the Shop's khata, online only, with the caller's key: a receipt queued offline would count twice. */
/** Add party / Edit party: the list and the open khata are read again after. */
export const savePartyForm = createAsyncThunk<{ id: string; name: string }, { id: string | null; values: PartyFormValues; key: string }, { rejectValue: ApiError }>(
  'parties/save',
  async ({ id, values, key }, { rejectWithValue }) => {
    try {
      return await saveParty(id, values, key);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

export const createLine = createAsyncThunk<{ amount: string }, { partyId: string; amount: string; note: string; entryDate: string; key: string }, { rejectValue: ApiError }>(
  'parties/createLine',
  async (input, { rejectWithValue }) => {
    try {
      await postReceipt(input);
      return { amount: input.amount };
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

const partiesSlice = createSlice({
  name: 'parties',
  initialState,
  reducers: {
    partyQueryChanged: (state, action: PayloadAction<Partial<PartyQuery>>) => {
      state.query = { ...state.query, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchParties.pending, (state) => {
        state.listStatus = 'loading';
        state.listError = null;
      })
      .addCase(fetchParties.fulfilled, (state, action) => {
        const p = action.payload;
        state.rows = p.page === 1 ? p.rows : [...state.rows, ...p.rows.filter((r) => !state.rows.some((x) => x.id === r.id))];
        state.page = p;
        state.listStatus = 'loaded';
        state.stale = false;
      })
      .addCase(fetchParties.rejected, (state, action) => {
        if (action.meta.aborted) return;
        state.listStatus = 'failed';
        state.listError = action.payload ?? null;
      })
      .addCase(fetchParty.pending, (state, action) => {
        state.partyStatus = 'loading';
        if (state.party?.id !== action.meta.arg.id) {
          state.party = null;
          state.lines = [];
          state.nextCursor = null;
        }
      })
      .addCase(fetchParty.fulfilled, (state, action) => {
        state.party = action.payload.party;
        state.lines = action.payload.lines;
        state.nextCursor = action.payload.nextCursor;
        state.partyStatus = 'loaded';
      })
      .addCase(fetchParty.rejected, (state, action) => {
        if (!action.meta.aborted) state.partyStatus = 'failed';
      })
      .addCase(fetchMoreLines.fulfilled, (state, action) => {
        state.lines = [...state.lines, ...action.payload.lines.filter((l) => !state.lines.some((x) => x.id === l.id))];
        state.nextCursor = action.payload.nextCursor;
      })
      // A saved line moves the party's balance and the list's totals: read both again.
      .addCase(savePartyForm.fulfilled, (state) => {
        state.stale = true;
      })
      .addCase(createLine.fulfilled, (state) => {
        state.stale = true;
      })
      // A bill on khata, or money against one, moves the party's balance too.
      .addCase(createBill.fulfilled, (state) => {
        state.stale = true;
      })
      .addCase(payBill.fulfilled, (state) => {
        state.stale = true;
      })
      .addCase(switchBusiness.fulfilled, () => initialState)
      .addCase(signOut.fulfilled, () => initialState);
  },
});

export const { partyQueryChanged } = partiesSlice.actions;
export default partiesSlice.reducer;
export const selectParties = (state: RootState): PartiesState => state.parties;
