import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Annapurna Cafe', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const ORDER = { id: 'c1', kind: 'token', number: '7', party: null, lines: [{ item_id: 'i1', name: 'Masala dosa', qty: '2.000', rate: '80.00', note: '' }], total: '160.00', status: 'preparing', ready_at: null, fulfil: null, advance: '0.00', balance: '160.00', invoice_id: null, created_at: new Date(Date.now() - 8 * 60000).toISOString() };
const ITEM = { id: 'i2', name: 'Filter coffee', unit: { code: 'NOS', allow_decimal: false }, selling_price: '30.00', tax_code: 'GST5', on_hand: null };
const server = (features = ['cafe_orders']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/cafe-orders' && call.method === 'GET') return ok([ORDER], { counts: { open: 1, advance: 0 }, soon: [] });
    if (call.url === '/sales/cafe-orders' && call.method === 'POST') return ok({ ...ORDER, id: 'c2', number: '8' });
    if (call.url === '/sales/cafe-orders/c1') return ok({ ...ORDER, ...(call.data as object) });
    if (call.url?.startsWith('/items')) return ok([ITEM]);
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-open-orders'));
  await screen.findByTestId('cafe-card');
};

describe('Business · Open orders', () => {
  it('shows a token with what was ordered, its total and how long ago', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByText('Token 7')).toBeTruthy();
    expect(screen.getByText('Masala dosa × 2')).toBeTruthy();
    expect(screen.getByText('₹160')).toBeTruthy();
    expect(screen.getByText('8 min')).toBeTruthy();
  });

  it('Mark served moves the order on the server', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('cafe-card'));
    await fireEvent.press(await screen.findByTestId('cafe-served'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH' && c.url === '/sales/cafe-orders/c1')?.data).toEqual({ status: 'served' }));
  });

  /** Adding items keeps what the table already ordered: the server replaces the lines it is sent. */
  it('Add items sends the old lines with the new one', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('cafe-card'));
    await fireEvent.press(await screen.findByTestId('cafe-add-items'));
    await fireEvent.press(await screen.findByTestId('cafe-add-item'));
    await fireEvent.press(await screen.findByTestId('cafe-item-i2'));
    await fireEvent.press(await screen.findByTestId('cafe-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH')?.data).toEqual({ lines: [{ item_id: 'i1', qty: '2.000' }, { item_id: 'i2', qty: '1' }] }));
  });

  it('a new token needs an item', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('cafe-new'));
    await fireEvent.press(await screen.findByTestId('cafe-save'));
    expect(await screen.findByText('Add at least one item.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url === '/sales/cafe-orders')).toBe(false);
  });

  it('is not offered without cafe_orders', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-open-orders')).toBeNull();
  });
});
