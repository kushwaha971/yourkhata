import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { todayIst } from '../../../utils/dates';
import { DEFAULT_BILL_PRESET, queryRange } from '../view-model/billDisplay';
import { signOut, switchBusiness } from '../../auth/redux/authThunks';
import { getBill, listBills, receiveOnBill, saveBill } from '../api/salesService';
import type { Bill, BillPage, BillQuery, BillRow, DraftLine, BillOrder, BillVehicle } from '../types';

/**
 * The Business app's bills: the list for a period and a search, with the
 * server's totals for exactly that, and one open bill. A switch to another business empties all of it.
 */
export interface SalesState {
  readonly query: BillQuery;
  readonly rows: BillRow[];
  readonly page: BillPage | null;
  readonly listStatus: 'idle' | 'loading' | 'loaded' | 'failed';
  readonly stale: boolean;
  readonly bill: Bill | null;
  readonly billStatus: 'idle' | 'loading' | 'loaded' | 'failed';
}

const initialState: SalesState = {
  query: { preset: DEFAULT_BILL_PRESET, q: '', range: null },
  rows: [],
  page: null,
  listStatus: 'idle',
  stale: false,
  bill: null,
  billStatus: 'idle',
};

export const fetchBills = createAsyncThunk<BillPage, { page: number }, { state: RootState; rejectValue: ApiError }>(
  'sales/list',
  async ({ page }, { getState, signal, rejectWithValue }) => {
    try {
      const query = getState().sales.query;
      return await listBills({ ...queryRange(query, todayIst()), q: query.q, page }, signal);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

export const fetchBill = createAsyncThunk<Bill, { id: string }, { rejectValue: ApiError }>('sales/one', async ({ id }, { signal, rejectWithValue }) => {
  try {
    return await getBill(id, signal);
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

/** Online only, with the caller's keys: a bill queued offline could be issued twice. */
export const createBill = createAsyncThunk<
  Bill,
  { partyId: string | null; lines: readonly DraftLine[]; date: string; paidNow: boolean; draftKey: string; issueKey: string; order?: BillOrder | null; siteId?: string; vehicle?: BillVehicle | null },
  { rejectValue: ApiError }
>('sales/create', async (input, { rejectWithValue }) => {
  try {
    return await saveBill(input);
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

export const payBill = createAsyncThunk<void, { bill: Bill; amount: string; date: string; key: string }, { rejectValue: ApiError }>(
  'sales/pay',
  async (input, { rejectWithValue }) => {
    try {
      await receiveOnBill(input);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

const salesSlice = createSlice({
  name: 'sales',
  initialState,
  reducers: {
    salesQueryChanged: (state, action: PayloadAction<Partial<BillQuery>>) => {
      state.query = { ...state.query, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchBills.pending, (state) => {
        state.listStatus = 'loading';
      })
      .addCase(fetchBills.fulfilled, (state, action) => {
        const p = action.payload;
        state.rows = p.page === 1 ? p.rows : [...state.rows, ...p.rows.filter((r) => !state.rows.some((x) => x.id === r.id))];
        state.page = p;
        state.listStatus = 'loaded';
        state.stale = false;
      })
      .addCase(fetchBills.rejected, (state, action) => {
        if (!action.meta.aborted) state.listStatus = 'failed';
      })
      .addCase(fetchBill.pending, (state, action) => {
        state.billStatus = 'loading';
        if (state.bill?.id !== action.meta.arg.id) state.bill = null;
      })
      .addCase(fetchBill.fulfilled, (state, action) => {
        state.bill = action.payload;
        state.billStatus = 'loaded';
      })
      .addCase(fetchBill.rejected, (state, action) => {
        if (!action.meta.aborted) state.billStatus = 'failed';
      })
      // A new bill is read again on return, in whatever period is chosen.
      .addCase(createBill.fulfilled, (state, action) => {
        state.bill = action.payload;
        state.billStatus = 'loaded';
        state.stale = true;
      })
      .addCase(payBill.fulfilled, (state) => {
        state.stale = true;
      })
      .addCase(switchBusiness.fulfilled, () => initialState)
      .addCase(signOut.fulfilled, () => initialState);
  },
});

export const { salesQueryChanged } = salesSlice.actions;
export default salesSlice.reducer;
export const selectSales = (state: RootState): SalesState => state.sales;
