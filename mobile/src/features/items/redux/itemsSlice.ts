import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';

import { toApiError, type ApiError } from '../../../api/client';
import type { RootState } from '../../../store';
import { signOut, switchBusiness } from '../../auth/redux/authThunks';
import { createBill } from '../../sales/redux/salesSlice';
import { createItem, getItem, listItems, postAdjustment, setArchived, updateItem } from '../api/itemService';
import type { AdjustReason, Item, ItemFormValues, ItemPage, ItemRow, StockTab } from '../types';

/**
 * Items, as the web's `itemListSlice` + `itemDetailSlice`: the list with its
 * stock tab and search, and one open item. A bill moves stock, so a saved
 * bill marks both stale. A switch to another business empties everything.
 */
export interface ItemsState {
  readonly query: { readonly q: string; readonly tab: StockTab };
  readonly rows: ItemRow[];
  readonly page: ItemPage | null;
  readonly listStatus: 'idle' | 'loading' | 'loaded' | 'failed';
  readonly stale: boolean;
  readonly item: Item | null;
  readonly itemStatus: 'idle' | 'loading' | 'loaded' | 'failed' | 'missing';
}

const initialState: ItemsState = { query: { q: '', tab: 'all' }, rows: [], page: null, listStatus: 'idle', stale: false, item: null, itemStatus: 'idle' };

const reject = (thrown: unknown): ApiError => toApiError(thrown);

export const fetchItems = createAsyncThunk<ItemPage, { page: number }, { state: RootState; rejectValue: ApiError }>(
  'items/list',
  async ({ page }, { getState, signal, rejectWithValue }) => {
    try {
      return await listItems({ ...getState().items.query, page }, signal);
    } catch (thrown) {
      return rejectWithValue(reject(thrown));
    }
  }
);

export const fetchItem = createAsyncThunk<Item, { id: string }, { rejectValue: ApiError }>('items/one', async ({ id }, { signal, rejectWithValue }) => {
  try {
    return await getItem(id, signal);
  } catch (thrown) {
    return rejectWithValue(reject(thrown));
  }
});

export const saveItem = createAsyncThunk<Item, { id: string | null; values: ItemFormValues; version: number; key: string }, { rejectValue: ApiError }>(
  'items/save',
  async ({ id, values, version, key }, { rejectWithValue }) => {
    try {
      return id ? await updateItem(id, values, version) : await createItem(values, key);
    } catch (thrown) {
      return rejectWithValue(reject(thrown));
    }
  }
);

export const archiveItem = createAsyncThunk<Item, { id: string; archived: boolean }, { rejectValue: ApiError }>(
  'items/archive',
  async ({ id, archived }, { rejectWithValue }) => {
    try {
      return await setArchived(id, archived);
    } catch (thrown) {
      return rejectWithValue(reject(thrown));
    }
  }
);

export const adjustStock = createAsyncThunk<
  string,
  { itemId: string; qty: string; reason: AdjustReason; note: string; date: string; unitCost: string | null; key: string },
  { rejectValue: ApiError }
>('items/adjust', async ({ key, ...input }, { rejectWithValue }) => {
  try {
    return await postAdjustment(input, key);
  } catch (thrown) {
    return rejectWithValue(reject(thrown));
  }
});

const itemsSlice = createSlice({
  name: 'items',
  initialState,
  reducers: {
    itemQueryChanged: (state, action: PayloadAction<Partial<ItemsState['query']>>) => {
      state.query = { ...state.query, ...action.payload };
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchItems.pending, (state) => {
        state.listStatus = 'loading';
      })
      .addCase(fetchItems.fulfilled, (state, action) => {
        const p = action.payload;
        state.rows = p.page === 1 ? p.rows : [...state.rows, ...p.rows.filter((r) => !state.rows.some((x) => x.id === r.id))];
        state.page = p;
        state.listStatus = 'loaded';
        state.stale = false;
      })
      .addCase(fetchItems.rejected, (state, action) => {
        if (!action.meta.aborted) state.listStatus = 'failed';
      })
      .addCase(fetchItem.pending, (state, action) => {
        state.itemStatus = 'loading';
        if (state.item?.id !== action.meta.arg.id) state.item = null;
      })
      .addCase(fetchItem.fulfilled, (state, action) => {
        state.item = action.payload;
        state.itemStatus = 'loaded';
      })
      .addCase(fetchItem.rejected, (state, action) => {
        if (!action.meta.aborted) state.itemStatus = action.payload?.status === 404 ? 'missing' : 'failed';
      })
      .addCase(saveItem.fulfilled, (state, action) => {
        state.item = action.payload;
        state.itemStatus = 'loaded';
        state.stale = true;
      })
      .addCase(archiveItem.fulfilled, (state, action) => {
        state.item = action.payload;
        state.stale = true;
      })
      .addCase(adjustStock.fulfilled, (state) => {
        state.stale = true;
      })
      .addCase(createBill.fulfilled, (state) => {
        state.stale = true;
      })
      .addCase(switchBusiness.fulfilled, () => initialState)
      .addCase(signOut.fulfilled, () => initialState);
  },
});

export const { itemQueryChanged } = itemsSlice.actions;
export default itemsSlice.reducer;
export const selectItems = (state: RootState): ItemsState => state.items;
