import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = {
  id: 't1',
  membership_id: 'm1',
  name: 'Sharma Kirana',
  role: 'owner',
  is_default: true,
  status: 'active',
  tenant_status: 'active',
  onboarding_step: 4,
  primary_app: 'shop',
};
const ME = {
  ...SESSION,
  tenants: [SHOP],
  active_tenant_id: 't1',
  landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' },
};
const DASH = {
  tiles: { to_collect: { amount: '0.00' } },
  recent_activity: [],
  low_stock_items: [],
  first_use: { has_party: true, has_item: true, has_document: true },
};
const ROW = {
  id: 'p1',
  name: 'Mehta Builders',
  mobile: '+919826011223',
  is_customer: true,
  is_supplier: false,
  balance: '0.00',
  status: 'active',
  last_activity_at: null,
  collection_date: null,
  tags: [],
};
const META = {
  page: 1,
  page_size: 25,
  total: 1,
  total_pages: 1,
  totals: { receivable: '0.00', payable: '0.00', count: 1 },
  has_any: true,
};
const DETAIL = {
  ...ROW,
  gstin: '',
  shop_balance: '0.00',
  credit_limit: '25000.00',
  credit_days: 30,
  email: '',
  notes: 'Pays monthly',
  billing_address: { city: 'Indore' },
};

const server = (
  over: (
    c: Parameters<Parameters<typeof installFakeApi>[0]>[0],
  ) => { status: number; body: unknown } | null = () => null,
) =>
  installFakeApi(call => {
    const mine = over(call);
    if (mine) return mine;
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/parties' && call.method === 'GET')
      return ok([ROW], META);
    if (call.url === '/parties' && call.method === 'POST')
      return {
        status: 201,
        body: { data: { ...DETAIL, id: 'p9', name: 'Ramesh Traders' } },
      };
    if (
      call.url === '/parties/p9' ||
      (call.url === '/parties/p1' && call.method === 'GET')
    )
      return ok(
        call.url.endsWith('p9')
          ? { ...DETAIL, id: 'p9', name: 'Ramesh Traders' }
          : DETAIL,
      );
    if (call.url === '/parties/p1' && call.method === 'PATCH')
      return ok(DETAIL);
    if (call.url.endsWith('/ledger-entries'))
      return ok([], { has_more: false });
    return apiError(404, 'not_found');
  });

const openParties = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-parties'));
  await screen.findByText('Mehta Builders');
};

describe('Business · Add party', () => {
  /** Add party used to open the website; it is the web's form now, with the web's body. */
  it('adds a customer with an opening balance and opens their khata', async () => {
    server();
    await openParties();
    await fireEvent.press(screen.getByTestId('parties-add'));
    await fireEvent.press(await screen.findByTestId('party-form-save'));
    expect(await screen.findByText("Enter the contact's name.")).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId('party-form-name'),
      'Ramesh Traders',
    );
    await fireEvent.changeText(
      screen.getByTestId('party-form-mobile'),
      '98260 11224',
    );
    await fireEvent.changeText(
      screen.getByTestId('party-form-opening'),
      '2300',
    );
    await fireEvent.changeText(screen.getByTestId('party-form-city'), 'Indore');
    await fireEvent.press(screen.getByTestId('party-form-save'));
    expect(await screen.findByTestId('screen-party')).toBeTruthy();
    const post = calls.find(c => c.url === '/parties' && c.method === 'POST');
    expect(post?.data).toMatchObject({
      name: 'Ramesh Traders',
      mobile: '9826011224',
      is_customer: true,
      is_supplier: false,
      opening_balance_amount: '2300',
      opening_balance_direction: 'debit',
      opening_balance_as_of: expect.any(String),
      billing_address: { city: 'Indore' },
    });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('refuses a party that is neither customer nor supplier', async () => {
    server();
    await openParties();
    await fireEvent.press(screen.getByTestId('parties-add'));
    await fireEvent.changeText(
      await screen.findByTestId('party-form-name'),
      'X',
    );
    await fireEvent.press(screen.getByTestId('party-form-customer'));
    await fireEvent.press(screen.getByTestId('party-form-save'));
    expect(await screen.findByTestId('party-form-type-error')).toBeTruthy();
    expect(calls.some(c => c.method === 'POST' && c.url === '/parties')).toBe(
      false,
    );
  });

  /** The opening balance is create-only on the server; an edit never sends it. */
  it('edits a party from its khata with the server’s values, and no opening balance', async () => {
    server();
    await openParties();
    await fireEvent.press(screen.getByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('party-edit'));
    expect(await screen.findByDisplayValue('25000.00')).toBeTruthy();
    expect(screen.queryByTestId('party-form-opening')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('party-form-days'), '45');
    await fireEvent.press(screen.getByTestId('party-form-save'));
    await waitFor(() =>
      expect(calls.some(c => c.method === 'PATCH')).toBe(true),
    );
    const patch = calls.find(c => c.method === 'PATCH');
    expect(patch?.data).toMatchObject({
      credit_days: 45,
      notes: 'Pays monthly',
      billing_address: { city: 'Indore' },
    });
    expect(patch?.data).not.toHaveProperty('opening_balance_amount');
  });

  /** Owner, 12 Dec 2026: the website's Customer form offers the phone's contacts; the phone's did not. */
  it('fills the name and mobile from a picked contact', async () => {
    const { NativeModules } = require('react-native');
    NativeModules.YkMedia = { pickContact: jest.fn().mockResolvedValue({ name: 'Ramesh Kumar', phone: '+91 98765 43210' }) };
    try {
      server();
      await openParties();
      await fireEvent.press(screen.getByTestId('parties-add'));
      await fireEvent.press(await screen.findByTestId('party-form-contacts'));
      await waitFor(() => expect(screen.getByTestId('party-form-name').props.value).toBe('Ramesh Kumar'));
      expect(screen.getByTestId('party-form-mobile').props.value).toBe('9876543210');
    } finally {
      delete NativeModules.YkMedia;
    }
  });
});

