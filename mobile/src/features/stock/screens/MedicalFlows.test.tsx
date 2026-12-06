import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Sharma Medical', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const EXP = [{ item: { id: 'i1', name: 'Crocin 500', }, batch_no: 'B12', expiry: '2026-12-20', days: 14, qty: '30.000', value: '450.00', supplier: 'Medi Distributors', purchase_id: 'p1' }];
const SHORT = [
  { item: { id: 'i1', name: 'Crocin 500', unit_code: 'STRIP', salt: 'Paracetamol' }, reason: 'asked', asked_count: 3, on_hand: '0.000', qty: '10.000', supplier: { id: 's1', name: 'Medi Distributors' }, last_rate: '18.50' },
  { item: { id: 'i2', name: 'Dolo 650', unit_code: 'STRIP', salt: null }, reason: 'low', asked_count: 0, on_hand: '2.000', qty: '5.000', supplier: null, last_rate: null },
];
const server = (features = ['batches']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/stock/expiry') return ok(EXP, { counts: { expired: 2, '30': 1, '60': 4, '90': 6 } });
    if (call.url === '/stock/short-book' && call.method === 'GET') return ok(SHORT, { counts: { items: 2, distributors: 1, asked_today: 3 } });
    if (call.url === '/purchases/orders') return ok({ id: 'po1' });
    if (call.url === '/stock/short-book/ordered') return ok({ closed: 1 });
    return apiError(404, 'not_found');
  });

describe('Business · Expiry and Short book (medical)', () => {
  it("Expiry shows the server's counts, a batch and the value at risk", async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-expiry'));
    expect(await screen.findByText('Next 30 days · 1')).toBeTruthy();
    expect(screen.getByText('Expired · 2')).toBeTruthy();
    expect(screen.getByText('In 14 days')).toBeTruthy();
    expect(screen.getByTestId('expiry-value').props.children).toBe('Stock value ₹450');
  });

  /** A medicine with no distributor cannot be ordered and must stay in the book. */
  it('Make purchase orders orders per distributor and leaves one with none', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-short-book'));
    expect(await screen.findByText('Items 2 · Distributors 1 · Asked by customers today 3')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('short-book-make'));
    await waitFor(() => expect(calls.find((c) => c.url === '/purchases/orders')?.data).toEqual({ party_id: 's1', lines: [{ item_id: 'i1', qty: '10.000', unit_cost: '18.50' }] }));
    expect(calls.find((c) => c.url === '/stock/short-book/ordered')?.data).toEqual({ item_ids: ['i1'] });
    expect(await screen.findByText('Medi Distributors · 1 medicine')).toBeTruthy();
  });

  it('neither is offered without batches', async () => {
    server(['serials']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-expiry')).toBeNull();
    expect(screen.queryByTestId('more-short-book')).toBeNull();
  });
});
