import { render } from '@testing-library/react-native';

import App from '../../App';
import { tokenStore } from '../api/tokenStore';
import { makeStore } from '../store';

/** The whole app, on a fresh store, behind whatever `installFakeApi` serves. */
export const renderApp = async (options: { signedIn?: boolean } = {}) => {
  if (options.signedIn) await tokenStore.save({ access: 'a1', refresh: 'r1' });
  else await tokenStore.clear();
  const store = makeStore();
  // RNTL 14 renders asynchronously.
  const view = await render(<App store={store} />);
  return { store, ...view };
};

export const SESSION = {
  user: { id: 'u1', name: 'Asha', mobile: '+919876543210', locale: 'en', is_new: false },
  tenants: [],
  active_tenant_id: null,
  landing: { kind: 'no_business' },
};

export const PEOPLE_META = (total: number, page = 1) => ({
  total,
  page,
  page_size: 25,
  totals: { to_get: '4500.00', to_give: '1500.00', net: '3000.00', people_to_get: 1, people_to_give: 1, people: total },
});

export const person = (id: string, name: string, balance: string, extra: Record<string, unknown> = {}) => ({
  id,
  name,
  mobile: '+919812345618',
  balance,
  last_entry_date: null,
  last_entry_note: '',
  archived: false,
  since: '2026-11-01',
  ...extra,
});
