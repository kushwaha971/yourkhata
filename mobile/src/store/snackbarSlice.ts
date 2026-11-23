import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/**
 * The one snackbar (CLAUDE.md: errors surface through the global snackbar,
 * mounted once, never per screen). A thunk that fails with something the
 * screen does not draw itself dispatches `snackbarShown`.
 */
export interface SnackbarState {
  readonly id: number;
  readonly message: string;
  readonly tone: 'error' | 'info';
}

const initialState: SnackbarState | null = null as SnackbarState | null;

const snackbarSlice = createSlice({
  name: 'snackbar',
  initialState,
  reducers: {
    snackbarShown: (state, action: PayloadAction<{ message: string; tone?: 'error' | 'info' }>) => ({
      id: (state?.id ?? 0) + 1,
      message: action.payload.message,
      tone: action.payload.tone ?? 'error',
    }),
    snackbarDismissed: () => null,
  },
});

export const { snackbarShown, snackbarDismissed } = snackbarSlice.actions;
export default snackbarSlice.reducer;
