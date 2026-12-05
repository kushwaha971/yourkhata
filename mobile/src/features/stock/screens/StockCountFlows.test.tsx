import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const SUMMARY = (counted: number, differ: number) => ({ id: 'c1', status: 'open', started_at: '2026-12-05T10:00:00Z', counted, differ, items_total: 2, value_change: differ ? '-600.00' : '0.00' });
const LINE = { item_id: 'i1', name: 'Ambuja Cement 50 kg', sku: 'AC50', barcode: null, unit_code: 'BAG', allow_decimal: false, books_qty: '40.000', counted_qty: null, difference: null };

describe('Business · Stock count', () => {
  it('opens the count, takes a shelf count, and saves only after confirming', async () => {
    let counted = 0;
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/stock-counts/open') return ok(SUMMARY(counted, counted));
      if (call.url === '/stock-counts/c1/lines') return ok([counted ? { ...LINE, counted_qty: '38.000', difference: '-2.000' } : LINE], { page: 1, page_size: 50, total: 1 });
      if (call.url === '/stock-counts/c1/lines/i1') {
        counted = 1;
        return ok({ summary: SUMMARY(1, 1) });
      }
      if (call.url === '/stock-counts/c1/save') return ok({ ...SUMMARY(1, 1), status: 'saved' });
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-stock-count'));
    expect(await screen.findByText('In books 40 BAG · Not counted yet')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ambuja Cement 50 kg'));
    await fireEvent.changeText(await screen.findByTestId('stock-count-qty'), '38');
    await fireEvent.press(screen.getByTestId('stock-count-line-save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/stock-counts/c1/lines/i1')?.data).toEqual({ qty: '38' }));
    expect(await screen.findByText('In books 40 BAG · Counted 38 BAG')).toBeTruthy();
    expect(screen.getByTestId('stock-count-tally')).toHaveTextContent(/1 differs/);
    await fireEvent.press(screen.getByTestId('stock-count-save'));
    expect(calls.some((c) => c.url === '/stock-counts/c1/save')).toBe(false);
    expect(await screen.findByText('1 item differs. Its stock will be set to what you counted.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stock-count-confirm'));
    await waitFor(() => expect(calls.some((c) => c.url === '/stock-counts/c1/save')).toBe(true));
  });
});
