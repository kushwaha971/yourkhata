import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { todayIst } from '../../../utils/dates';
import { signOut, switchBusiness } from '../../auth/redux/authThunks';
import { createExpense, getExpense, listExpenses, voidExpense } from '../api/expenseService';
import type { Expense, ExpenseFormValues, ExpensePage, ExpensePreset, ExpenseTab } from '../types';
import { resolvePreset } from '../view-model/expenseDisplay';

/** The web's `expenseListSlice` + form: one period's list with the server's totals, and one open expense. */
export interface ExpensesState {
  readonly query: { readonly preset: ExpensePreset; readonly tab: ExpenseTab; readonly search: string };
  readonly rows: Expense[];
  readonly page: ExpensePage | null;
  readonly listStatus: 'idle' | 'loading' | 'loaded' | 'failed';
  readonly stale: boolean;
  readonly expense: Expense | null;
}

const initialState: ExpensesState = { query: { preset: 'thisMonth', tab: 'all', search: '' }, rows: [], page: null, listStatus: 'idle', stale: false, expense: null };

export const fetchExpenses = createAsyncThunk<ExpensePage, { page: number }, { state: RootState; rejectValue: ApiError }>(
  'expenses/list',
  async ({ page }, { getState, signal, rejectWithValue }) => {
    const q = getState().expenses.query;
    try {
      return await listExpenses({ ...resolvePreset(q.preset, todayIst()), tab: q.tab, search: q.search, page }, signal);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

export const fetchExpense = createAsyncThunk<Expense, { id: string }, { rejectValue: ApiError }>('expenses/one', async ({ id }, { signal, rejectWithValue }) => {
  try {
    return await getExpense(id, signal);
  } catch (thrown) {
    return rejectWithValue(toApiError(thrown));
  }
});

export const saveExpense = createAsyncThunk<Expense, { values: ExpenseFormValues; key: string }, { rejectValue: ApiError }>(
  'expenses/save',
  async ({ values, key }, { rejectWithValue }) => {
    try {
      return await createExpense(values, key);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

export const voidOne = createAsyncThunk<Expense, { id: string; reason: string; key: string }, { rejectValue: ApiError }>(
  'expenses/void',
  async ({ id, reason, key }, { rejectWithValue }) => {
    try {
      return await voidExpense(id, reason, key);
    } catch (thrown) {
      return rejectWithValue(toApiError(thrown));
    }
  }
);

const slice = createSlice({
  name: 'expenses',
  initialState,
  reducers: {
    expenseQueryChanged: (state, action: PayloadAction<Partial<ExpensesState['query']>>) => {
      state.query = { ...state.query, ...action.payload };
    },
    expenseOpened: (state, action: PayloadAction<Expense>) => {
      state.expense = action.payload;
    },
  },
  extraReducers: (b) => {
    b.addCase(fetchExpenses.pending, (state) => {
      state.listStatus = 'loading';
    })
      .addCase(fetchExpenses.fulfilled, (state, action) => {
        const p = action.payload;
        state.rows = p.page === 1 ? p.rows : [...state.rows, ...p.rows.filter((r) => !state.rows.some((x) => x.id === r.id))];
        state.page = p;
        state.listStatus = 'loaded';
        state.stale = false;
      })
      .addCase(fetchExpenses.rejected, (state, action) => {
        if (!action.meta.aborted) state.listStatus = 'failed';
      })
      .addCase(fetchExpense.fulfilled, (state, action) => {
        state.expense = action.payload;
      })
      .addCase(saveExpense.fulfilled, (state) => {
        state.stale = true;
      })
      .addCase(voidOne.fulfilled, (state, action) => {
        state.expense = action.payload;
        state.stale = true;
      })
      .addCase(switchBusiness.fulfilled, () => initialState)
      .addCase(signOut.fulfilled, () => initialState);
  },
});

export const { expenseQueryChanged, expenseOpened } = slice.actions;
export default slice.reducer;
export const selectExpenses = (state: RootState): ExpensesState => state.expenses;
