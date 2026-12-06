import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Soni Jewellers', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const ORDER = { id: 'o1', number: 'ORD-0001', party: { id: 'p1', name: 'Ramesh Patil', mobile: null }, what: 'Mangalsutra', approx_weight_g: '12.500', purity: 'gold_22k', deliver_on: '2099-01-01', advance: '5000.00', fixed_rate: null, status: 'open', with_karigar: null, karigar_id: null };
const KARIGARS = {
  rows: [{ id: 'k1', name: 'Suresh', wastage_limit_pct: '3.00', issued_g: '10.000', received_g: '9.800', with_g: '0.000', wastage_pct: '2.00', over_limit: false }],
  open_lots: [{ id: 'l1', karigar: { id: 'k1', name: 'Suresh' }, order_number: null, purity: 'gold_22k', issued_g: '20.000', issued_on: '2026-12-01', received_g: null, tagged_g: '0', tag_count: 0, last_item_id: null }],
  to_tag: [], gold_with_karigars: '20.000',
};

const server = (features = ['jewellery']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/custom-orders' && call.method === 'POST') return ok({ ...ORDER, id: 'o2', number: 'ORD-0002' });
    if (call.url === '/sales/custom-orders') return ok({ rows: [ORDER], open: 1, advance_held: '5000.00' });
    if (call.url === '/sales/custom-orders/o1/status') return ok({ ...ORDER, status: (call.data as { status: string }).status });
    if (call.url === '/sales/karigars' && call.method === 'GET') return ok(KARIGARS);
    if (call.url === '/sales/karigar-lots/l1/receive') return ok({ ...KARIGARS.open_lots[0], received_g: '19.600' });
    if (call.url?.startsWith('/parties')) return ok([{ id: 'p1', name: 'Ramesh Patil', mobile: '', balance: '0', last_activity_at: null }], { meta: { total: 1 } });
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-custom-orders'));
  await screen.findByTestId('custom-order-card');
};

describe('Business · Custom orders', () => {
  it("shows the server's count, advance held and gold with karigars", async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByTestId('custom-order-count').props.children.join('')).toBe('Open 1 · Advance held ₹5,000 · Gold with karigars 20.000 g');
    expect(screen.getByText('Mangalsutra · 12.5 g · 22K 916')).toBeTruthy();
    expect(screen.getByText('Given 10.000 g · Back 9.800 g · With karigar 0.000 g')).toBeTruthy();
  });

  it('Mark ready moves the order on the server', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('custom-order-move'));
    await waitFor(() => expect(calls.find((c) => c.url === '/sales/custom-orders/o1/status')?.data).toEqual({ status: 'ready' }));
  });

  /** A cancel is one tap from the card: it must ask, and say what happens to the advance. */
  it('Cancel asks first and says the advance stays with the customer', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('custom-order-cancel'));
    expect(await screen.findByText('Its advance stays with the customer as money you can use on a later bill.')).toBeTruthy();
    expect(calls.some((c) => c.url === '/sales/custom-orders/o1/status')).toBe(false);
    await fireEvent.press(screen.getByTestId('custom-order-cancel-confirm'));
    await waitFor(() => expect(calls.find((c) => c.url === '/sales/custom-orders/o1/status')?.data).toEqual({ status: 'cancelled' }));
  });

  it('Receive back posts the weight with "more to come"', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('karigar-receive'));
    await fireEvent.changeText(await screen.findByTestId('karigar-received'), '19.6');
    await fireEvent.press(screen.getByTestId('karigar-receive-save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/sales/karigar-lots/l1/receive')?.data).toEqual({ received_g: '19.6', more_to_come: false }));
  });

  it('a new order needs a customer, what to make and a date before anything is sent', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('custom-order-new'));
    await fireEvent.press(await screen.findByTestId('custom-order-save'));
    expect(calls.some((c) => c.method === 'POST' && c.url === '/sales/custom-orders')).toBe(false);
  });

  it('is not offered without the jewellery feature', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-custom-orders')).toBeNull();
  });
});
