import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const WHOLESALE = { id: 'pl1', name: 'Wholesale', adjust_percent: '-5.00', rate_count: 1, party_count: 3 };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/price-lists' && call.method === 'GET') return ok([WHOLESALE]);
    if (call.url === '/price-lists' && call.method === 'POST') return { status: 201, body: { data: { ...WHOLESALE, id: 'pl2', name: 'Contractors', adjust_percent: '10.00', rate_count: 0, party_count: 0 } } };
    if (call.url === '/price-lists/pl1/rates') return ok({ ...WHOLESALE, rates: [{ item: { id: 'i1', name: 'Ambuja Cement 50 kg', sku: 'AC50', unit_code: 'BAG' }, selling_price: '395.00', from_percent: '375.25', rate: '370.00' }] });
    if (call.url === '/price-lists/pl2/rates') return ok({ id: 'pl2', name: 'Contractors', adjust_percent: '10.00', rate_count: 0, party_count: 0, rates: [] });
    if (call.url === '/price-lists/pl1/rate') return ok({});
    return apiError(404, 'not_found');
  });

const openLists = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-price-lists'));
};

describe('Business · Price lists', () => {
  it('lists each price list with its rule in dev’s words', async () => {
    server();
    await openLists();
    expect(await screen.findByText('Wholesale')).toBeTruthy();
    expect(screen.getByText('5% below usual price · 1 pinned rate · 3 customers')).toBeTruthy();
  });

  /** Dev's checks: a name, and a percentage between -100 and 1000. */
  it('refuses a list without a name or with an impossible change, then creates one', async () => {
    server();
    await openLists();
    await fireEvent.press(await screen.findByTestId('price-lists-new'));
    await fireEvent.changeText(screen.getByTestId('price-list-pct'), '-200');
    await fireEvent.press(screen.getByTestId('price-list-create'));
    expect(await screen.findByText('Enter a name, like Wholesale.')).toBeTruthy();
    expect(screen.getByText('Enter a percentage between -100 and 1000, like -5.')).toBeTruthy();
    expect(calls.some((c) => c.url === '/price-lists' && c.method === 'POST')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('price-list-name'), 'Contractors');
    await fireEvent.changeText(screen.getByTestId('price-list-pct'), '10');
    // The keyboard's tick creates: Create sits under the keyboard on a small phone.
    await fireEvent(screen.getByTestId('price-list-pct'), 'submitEditing');
    await waitFor(() => expect(calls.find((c) => c.url === '/price-lists' && c.method === 'POST')?.data).toEqual({ name: 'Contractors', adjust_percent: '10' }));
    expect(await screen.findByText('10% above usual price')).toBeTruthy();
  });

  it('shows a list’s pinned rates beside the usual price, and removes a pin', async () => {
    server();
    await openLists();
    await fireEvent.press(await screen.findByText('Wholesale'));
    expect(await screen.findByText('Usual price ₹395.00')).toBeTruthy();
    expect(screen.getByText('₹370.00')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ambuja Cement 50 kg'));
    await waitFor(() => expect(calls.find((c) => c.url === '/price-lists/pl1/rate')?.data).toEqual({ item_id: 'i1', rate: null }));
  });
});
