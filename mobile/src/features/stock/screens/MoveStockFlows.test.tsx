import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const SHOPROOM = { id: 'l1', name: 'Shop', code: 'MAIN', is_default: true };
const GODOWN = { id: 'l2', name: 'Godown', code: 'G1', is_default: false };

const server = (places: object[]) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/locations' && call.method === 'GET') return ok(places);
    if (call.url === '/locations' && call.method === 'POST') return { status: 201, body: { data: GODOWN } };
    if (call.url === '/items') return ok([{ id: 'i1', name: 'Ambuja Cement 50 kg', unit: { code: 'BAG', allow_decimal: false }, selling_price: '395.00', tax_code: 'GST18', track_stock: true, on_hand: '40.000' }]);
    if (call.url === '/stock-transfers/stock') return ok([{ item_id: 'i1', name: 'Ambuja Cement 50 kg', unit_code: 'BAG', allow_decimal: false, at_from: '30.000', at_to: '10.000' }]);
    if (call.url === '/stock-transfers') return { status: 201, body: { data: { id: 't1', number: 'TRF/26-27/0001' } } };
    return apiError(404, 'not_found');
  });

const openMove = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-move-stock'));
};

describe('Business · Move stock', () => {
  it('asks for a second place first when the shop has only one', async () => {
    server([SHOPROOM]);
    await openMove();
    expect(await screen.findByText('Add your godown')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('move-place-name'), 'Godown');
    await fireEvent.press(screen.getByTestId('move-place-add'));
    await waitFor(() => expect(calls.find((c) => c.url === '/locations' && c.method === 'POST')?.data).toEqual({ name: 'Godown' }));
  });

  /** Never more than From holds: dev's "Only 30 BAG in Shop", and nothing posted. */
  it('refuses more than From holds, then moves stock with an Idempotency-Key', async () => {
    server([SHOPROOM, GODOWN]);
    await openMove();
    await fireEvent.press(await screen.findByTestId('move-add-item'));
    await fireEvent.press(await screen.findByTestId('move-pick-i1'));
    expect(await screen.findByText('In Shop 30 BAG · In Godown 10 BAG')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('move-qty-i1'), '35');
    await fireEvent.press(screen.getByTestId('move-save'));
    expect(await screen.findByText('Only 30 BAG in Shop')).toBeTruthy();
    expect(calls.some((c) => c.url === '/stock-transfers')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('move-qty-i1'), '12');
    await fireEvent.press(screen.getByTestId('move-save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/stock-transfers')?.data).toEqual({ from_location_id: 'l1', to_location_id: 'l2', lines: [{ item_id: 'i1', qty: '12' }] }));
    expect(calls.find((c) => c.url === '/stock-transfers')?.headers['Idempotency-Key']).toBeTruthy();
  });
});
