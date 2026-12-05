import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const me = (active: Record<string, unknown>) => ({ ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: active, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const EST = { id: 'e1', kind: 'estimate', number: 'EST/26-27/0001', status: 'sent', party: { id: 'p1', name: 'Mehta Builders' }, walk_in_name: null, document_date: '2026-12-05', due_on: null, grand_total: '790.00', amount_paid: '0.00', amount_due: '0.00', subtotal: '790.00', discount_amount: '0.00', cgst_total: '0', sgst_total: '0', igst_total: '0', cess_total: '0', round_off: '0', version: 3, supplier: {}, links: {}, lines: [{ id: 'l1', description: 'Ambuja Cement 50 kg', qty: '2.000', unit_price: '395.00', line_total: '790.00' }] };

const server = (active: Record<string, unknown> = { features: [], words: {} }) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(active));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/estimates') return ok([EST], { page: 1, total_pages: 1, total: 1, totals: { count: 1, grand_total: '790.00' }, tabs: { sent: 1 } });
    if (call.url === '/sales/estimates/e1') return ok(EST);
    if (call.url === '/sales/estimates/e1/convert') return { status: 201, body: { data: { id: 'b9', number: 'INV/26-27/0009' } } };
    if (call.url === '/sales/estimates/e1/mark-accepted') return ok(EST);
    return apiError(404, 'not_found');
  });

const openMore = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
};

describe('Business · Estimates, orders, challans, credit notes', () => {
  /** Dev's Shop menu has these; the phone had none of them. */
  it('lists estimates with the server’s count, total and tab counts', async () => {
    server();
    await openMore();
    await fireEvent.press(await screen.findByTestId('more-estimates'));
    expect(await screen.findByText('Mehta Builders')).toBeTruthy();
    expect(screen.getByText('Sent 1')).toBeTruthy();
    expect(calls.find((c) => c.url === '/sales/estimates')?.params).toMatchObject({ date_from: expect.any(String) });
    await fireEvent.press(screen.getByText('Sent 1'));
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/estimates' && c.params?.tab === 'sent')).toBe(true));
  });

  it('marks an estimate accepted with its version, and converts it to a bill', async () => {
    server();
    await openMore();
    await fireEvent.press(await screen.findByTestId('more-estimates'));
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('flow-doc-accept'));
    await waitFor(() => expect(calls.find((c) => c.url === '/sales/estimates/e1/mark-accepted')?.data).toMatchObject({ version: 3 }));
    await fireEvent.press(screen.getByTestId('flow-doc-convert'));
    await fireEvent.press(await screen.findByTestId('flow-doc-confirm'));
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/estimates/e1/convert')).toBe(true));
  });

  /** B2 — orders and challans are only for the kinds that use them. */
  it('shows Sales orders and Delivery challans only when the business has orders', async () => {
    server();
    await openMore();
    expect(await screen.findByTestId('more-estimates')).toBeTruthy();
    expect(screen.queryByTestId('more-sales-orders')).toBeNull();
  });

  /** BP-22 #1 — a business's own word wins over the default, as the web's useBusinessTranslation. */
  it('uses the business’s own words and features from the session', async () => {
    server({ features: ['orders'], words: { en: { 'nav.estimates': 'Quotations' } } });
    await openMore();
    expect(await screen.findByText('Quotations')).toBeTruthy();
    expect(screen.getByTestId('more-sales-orders')).toBeTruthy();
    expect(screen.getByTestId('more-challans')).toBeTruthy();
  });
});
