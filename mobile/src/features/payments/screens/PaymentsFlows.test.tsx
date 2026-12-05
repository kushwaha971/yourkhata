import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ROW = { id: 'r1', number: 'RCT/26-27/0001', direction: 'in', party: { id: 'p1', name: 'Mehta Builders' }, payment_date: '2026-12-05', amount: '5000.00', primary_mode: 'upi', modes_count: 1, status: 'posted' };
const PAY = { ...ROW, note: '', reference: '', unallocated_amount: '1000.00', mode_breakup: [{ mode: 'upi', amount: '5000.00', reference: 'UTR9' }], allocations: [{ document_type: 'sales_document', document_id: 'b1', number: 'INV/26-27/0001', amount: '4000.00' }], void_reason: null, voided_at: null };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/payments' && call.method === 'GET') return ok([ROW], { page: 1, page_size: 25, total: 1, totals: { count: 1, count_in: 1, count_out: 0, amount_in: '5000.00', amount_out: '0.00' }, has_any: true });
    if (call.url === '/payments/r1') return ok(PAY);
    if (call.url === '/payments/r1/void') return ok({ ...PAY, status: 'void' });
    return apiError(404, 'not_found');
  });

const openPayments = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-payments'));
};

describe('Business · Payments', () => {
  it('lists the Business’s payments with the server’s money in and out, and filters by tab and mode', async () => {
    server();
    await openPayments();
    expect(await screen.findByText('Mehta Builders')).toBeTruthy();
    expect(calls.find((c) => c.url === '/payments')?.params).toMatchObject({ bucket: 'shop' });
    await fireEvent.press(screen.getByTestId('payments-tab-out'));
    await waitFor(() => expect(calls.some((c) => c.url === '/payments' && c.params?.direction === 'out')).toBe(true));
    await fireEvent.press(screen.getByTestId('payments-mode-upi'));
    await waitFor(() => expect(calls.some((c) => c.url === '/payments' && c.params?.mode === 'upi')).toBe(true));
  });

  it('shows what a payment settled and kept as advance, and cancels it with a quick reason', async () => {
    server();
    await openPayments();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    expect(await screen.findByText('INV/26-27/0001')).toBeTruthy();
    expect(screen.getByTestId('payment-advance')).toHaveTextContent('₹1,000 kept as advance');
    await fireEvent.press(screen.getByTestId('payment-void'));
    await fireEvent.press(await screen.findByText('Duplicate'));
    await fireEvent.press(screen.getByTestId('payment-void-confirm'));
    await waitFor(() => expect(calls.find((c) => c.url === '/payments/r1/void')?.data).toEqual({ reason: 'Duplicate' }));
  });
});
