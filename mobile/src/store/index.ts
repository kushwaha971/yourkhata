import { configureStore } from '@reduxjs/toolkit';

import { setSessionExpiredHandler } from '../api/client';
import authReducer, { sessionExpired } from '../features/auth/redux/authSlice';
import businessReducer from '../features/business/redux/businessSlice';
import businessesReducer from '../features/businesses/redux/businessesSlice';
import moneybookReducer from '../features/moneybook/redux/moneybookSlice';
import partiesReducer from '../features/parties/redux/partiesSlice';
import expensesReducer from '../features/expenses/redux/expensesSlice';
import itemsReducer from '../features/items/redux/itemsSlice';
import salesReducer from '../features/sales/redux/salesSlice';

import appReducer from './appSlice';
import snackbarReducer from './snackbarSlice';

/**
 * The app's store — the web's `store.ts` pattern: one reducer per feature
 * slice, thunks for every request. `makeStore` exists so each test gets a
 * fresh store rather than sharing one module-level instance.
 */
export const makeStore = () => {
  const store = configureStore({
    reducer: {
      app: appReducer,
      auth: authReducer,
      business: businessReducer,
      parties: partiesReducer,
      sales: salesReducer,
      items: itemsReducer,
      expenses: expensesReducer,
      businesses: businessesReducer,
      moneybook: moneybookReducer,
      snackbar: snackbarReducer,
    },
  });
  // The transport ends the session; the store is what the screens read.
  setSessionExpiredHandler(() => store.dispatch(sessionExpired()));
  return store;
};

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];
