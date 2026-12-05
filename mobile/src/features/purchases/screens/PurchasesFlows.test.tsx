import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ROW = { id: 'pb1', number: 'PB/26-27/0001', status: 'recorded', party: { id: 's1', name: 'Ambuja Depot' }, supplier_invoice_number: 'AD-778', document_date: '2026-12-01', due_on: '2026-12-31', grand_total: '12000.00', amount_paid: '2000.00', amount_due: '10000.00', is_overdue: false };
const BILL = { ...ROW, version: 2, subtotal: '12000.00', cgst_total: '0', sgst_total: '0', igst_total: '0', cess_total: '0', lines: [{ id: 'l1', description: 'Ambuja Cement 50 kg', qty: '40.000', unit_code: 'BAG', unit_cost: '300.00', tax_code: 'GST18', tax_rate: '18.00', line_total: '12000.00' }] };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/purchases/bills') return ok([ROW], { total: 1, totals: { count: 1, grand_total: '12000.00', amount_due: '10000.00' }, counts: { unpaid: 1 } });
    if (call.url === '/purchases/bills/pb1') return ok(BILL);
    if (call.url === '/payments') return { status: 201, body: { data: { id: 'pay1' } } };
    if (call.url === '/purchases/bills/pb1/void') return ok(BILL);
    return apiError(404, 'not_found');
  });

const openPurchases = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-purchases'));
};

describe('Business · Purchases', () => {
  /** Purchases are live on dev's Shop menu; the phone had none. */
  it('lists purchase bills with the server’s totals, counts and what is left to pay', async () => {
    server();
    await openPurchases();
    expect(await screen.findByText('Ambuja Depot')).toBeTruthy();
    expect(screen.getByText('To pay 1')).toBeTruthy();
    expect(screen.getAllByText('₹10,000.00').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByText('To pay 1'));
    await waitFor(() => expect(calls.some((c) => c.url === '/purchases/bills' && c.params?.tab === 'unpaid')).toBe(true));
  });

  it('pays the supplier against the bill, refusing more than is due', async () => {
    server();
    await openPurchases();
    await fireEvent.press(await screen.findByText('Ambuja Depot'));
    // The rate is the line's unit_cost ("10 BAG × —" on the emulator, 5 Dec), and the due row is dev's "To pay".
    expect(await screen.findByText('40 BAG × ₹300.00 · GST 18%')).toBeTruthy();
    expect(screen.getByText('To pay')).toBeTruthy();
    await fireEvent.press(await screen.findByTestId('purchase-pay'));
    expect(screen.getByTestId('purchase-pay-amount').props.value).toBe('10000');
    await fireEvent.changeText(screen.getByTestId('purchase-pay-amount'), '20000');
    await fireEvent.press(screen.getByTestId('purchase-pay-save'));
    expect(calls.some((c) => c.url === '/payments')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('purchase-pay-amount'), '4000');
    await fireEvent.press(screen.getByTestId('purchase-pay-mode-upi'));
    await fireEvent.press(screen.getByTestId('purchase-pay-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/payments')).toBe(true));
    const pay = calls.find((c) => c.url === '/payments');
    expect(pay?.data).toMatchObject({ direction: 'out', party_id: 's1', amount: '4000.00', mode_breakup: [{ mode: 'upi', amount: '4000.00' }], allocations: [{ document_type: 'purchase_document', document_id: 'pb1', amount: '4000.00' }] });
    expect(pay?.headers['Idempotency-Key']).toBeTruthy();
  });

  /** On a small phone the keyboard covers Pay; the keyboard's own tick must pay (emulator, 5 Dec). */
  it('pays from the keyboard’s tick', async () => {
    server();
    await openPurchases();
    await fireEvent.press(await screen.findByText('Ambuja Depot'));
    await fireEvent.press(await screen.findByTestId('purchase-pay'));
    await fireEvent(screen.getByTestId('purchase-pay-amount'), 'submitEditing');
    await waitFor(() => expect(calls.find((c) => c.url === '/payments')?.data).toMatchObject({ amount: '10000.00' }));
  });

  it('voids a bill only with a reason', async () => {
    server();
    await openPurchases();
    await fireEvent.press(await screen.findByText('Ambuja Depot'));
    await fireEvent.press(await screen.findByTestId('purchase-void'));
    await fireEvent.press(screen.getByTestId('purchase-void-confirm'));
    expect(await screen.findByText('Give a short reason (3–160 characters)')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('purchase-void-reason'), 'Wrong supplier');
    await fireEvent.press(screen.getByTestId('purchase-void-confirm'));
    await waitFor(() => expect(calls.find((c) => c.url === '/purchases/bills/pb1/void')?.data).toEqual({ reason: 'Wrong supplier' }));
  });
});
