import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ITEM = { id: 'i1', name: 'Ambuja Cement 50 kg', sku: 'AC50', unit_code: 'BAG' };

const server = (valuation = true) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/stock/summary')
      return ok([{ item: ITEM, category: { id: 'c', name: 'Cement' }, on_hand: '4.000', value: valuation ? '1200.00' : undefined, reorder_point: '10.000', stock_status: 'low', last_movement_at: null }], {
        page: 1, page_size: 25, total: 1, totals: { items: 1, value: valuation ? '1200.00' : null }, valuation_visible: valuation, has_any: true,
      });
    if (call.url === '/stock/low')
      return ok([{ item: { ...ITEM, allow_decimal: false }, on_hand: '4.000', reorder_point: '10.000', stock_status: 'low', last_purchase_cost: '300.00', suggested_qty: '16.000' }], { page: 1, page_size: 25, total: 1, totals: { low: 1, out: 0 } });
    return apiError(404, 'not_found');
  });

const openMore = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
};

describe('Business · Stock', () => {
  it('shows the stock summary with the server’s value, and asks for a status and zero stock', async () => {
    server();
    await openMore();
    await fireEvent.press(await screen.findByTestId('more-stock-summary'));
    expect(await screen.findByText('Ambuja Cement 50 kg')).toBeTruthy();
    expect(screen.getAllByText('₹1,200.00').length).toBeGreaterThan(0);
    expect(calls.find((c) => c.url === '/stock/summary')?.params).toMatchObject({ ordering: 'name' });
    await fireEvent.press(screen.getByTestId('stock-summary-status-low'));
    await waitFor(() => expect(calls.some((c) => c.url === '/stock/summary' && c.params?.status === 'low')).toBe(true));
    await fireEvent.press(screen.getByTestId('stock-summary-hide-zero'));
    await waitFor(() => expect(calls.some((c) => c.url === '/stock/summary' && c.params?.hide_zero === 'false')).toBe(true));
  });

  /** A member who may not see costs gets no value, and none is invented. */
  it('shows no stock value when the server hides costs', async () => {
    server(false);
    await openMore();
    await fireEvent.press(await screen.findByTestId('more-stock-summary'));
    await screen.findByText('Ambuja Cement 50 kg');
    expect(screen.queryByText('Stock value')).toBeNull();
    // The row has no amount then; its Low badge must still show.
    expect(screen.getAllByText('Low').length).toBe(2); // the filter chip and the row's badge
  });

  it('lists low stock in dev’s words with the suggested quantity', async () => {
    server();
    await openMore();
    await fireEvent.press(await screen.findByTestId('more-low-stock'));
    expect(await screen.findByText('4 BAG left · reorder at 10 · Purchase price ₹300.00')).toBeTruthy();
    expect(screen.getByText('16 BAG')).toBeTruthy();
  });
});
