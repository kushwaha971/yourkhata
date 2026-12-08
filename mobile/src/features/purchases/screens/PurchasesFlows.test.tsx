import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { expiryDate } from './NewPurchaseScreen';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ROW = { id: 'pb1', number: 'PB/26-27/0001', status: 'recorded', party: { id: 's1', name: 'Ambuja Depot' }, supplier_invoice_number: 'AD-778', document_date: '2026-12-01', due_on: '2026-12-31', grand_total: '12000.00', amount_paid: '2000.00', amount_due: '10000.00', is_overdue: false };
const BILL = { ...ROW, version: 2, subtotal: '12000.00', cgst_total: '0', sgst_total: '0', igst_total: '0', cess_total: '0', lines: [{ id: 'l1', description: 'Ambuja Cement 50 kg', qty: '40.000', unit_code: 'BAG', unit_cost: '300.00', tax_code: 'GST18', tax_rate: '18.00', line_total: '12000.00' }] };

type Reply = { status: number; body: unknown };
const ITEMS = [
  { id: 'i1', name: 'Ambuja Cement 50 kg', unit: { code: 'BAG' }, purchase_price: '300.00', tracking: 'none' },
  { id: 'i2', name: 'Dolo 650', unit: { code: 'STRIP' }, purchase_price: '20.00', tracking: 'batch' },
  { id: 'i3', name: 'Redmi 13C', unit: { code: 'PCS' }, purchase_price: '8000.00', tracking: 'serial' },
];
const server = (over: (call: Parameters<Parameters<typeof installFakeApi>[0]>[0]) => Reply | null = () => null) =>
  installFakeApi((call) => {
    const mine = over(call);
    if (mine) return mine;
    if (call.url === '/items') return ok(ITEMS);
    if (call.url === '/parties') return ok([{ id: 's1', name: 'Ambuja Depot', balance: '0.00' }], { page: 1, total: 1, total_pages: 1 });
    if (call.url === '/purchases/bills' && call.method === 'POST') return { status: 201, body: { data: { ...BILL, id: 'pb9', status: 'draft', version: 1, grand_total: '354.00' } } };
    if (call.url === '/purchases/bills/pb9/record') return ok({ ...BILL, id: 'pb9', number: 'PB/26-27/0009', grand_total: '354.00' });
    if (call.url === '/purchases/bills/pb9') return ok({ ...BILL, id: 'pb9' });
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

  describe('New purchase', () => {
    const start = async () => {
      await openPurchases();
      await fireEvent.press(await screen.findByTestId('purchases-new'));
      await screen.findByTestId('screen-new-purchase');
    };
    const pickSupplier = async () => {
      await fireEvent.press(screen.getByTestId('new-purchase-supplier'));
      await fireEvent.press(await screen.findByText('Ambuja Depot'));
    };

    /** Dev's "New purchase": the phone could pay and void a bought bill but never write one. */
    it('records a bill: a draft the server prices, then record with the server’s own total when paid now', async () => {
      server();
      await start();
      await pickSupplier();
      await fireEvent.changeText(screen.getByTestId('new-purchase-invoice'), 'ad-901');
      await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
      await fireEvent.changeText(await screen.findByTestId('line-qty'), '2');
      await fireEvent.press(screen.getByTestId('line-keep'));
      await fireEvent.press(screen.getByText('Paid now'));
      await fireEvent.press(screen.getByTestId('new-purchase-save'));
      await waitFor(() => expect(calls.some((c) => c.url === '/purchases/bills/pb9/record')).toBe(true));
      expect(calls.find((c) => c.url === '/purchases/bills' && c.method === 'POST')?.data).toMatchObject({
        party_id: 's1', supplier_invoice_number: 'ad-901', lines: [{ item_id: 'i1', qty: '2', unit_cost: '300' }],
      });
      const rec = calls.find((c) => c.url === '/purchases/bills/pb9/record');
      expect(rec?.data).toEqual({ version: 1, payment: { payment_date: expect.any(String), mode_breakup: [{ mode: 'cash', amount: '354.00' }] } });
      expect(rec?.headers['Idempotency-Key']).toBeTruthy();
    });

    it('asks for a supplier before anything is sent', async () => {
      server();
      await start();
      await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
      await fireEvent.press(await screen.findByTestId('line-keep'));
      await fireEvent.press(screen.getByTestId('new-purchase-save'));
      expect(await screen.findByText('Choose a supplier')).toBeTruthy();
      expect(calls.some((c) => c.method === 'POST')).toBe(false);
    });

    /** A medicine without its batch and expiry cannot be sold by the oldest-first rule later. */
    it('sends a batch item’s batch and month-end expiry, and an IMEI phone one number per piece', async () => {
      server();
      await start();
      await pickSupplier();
      await fireEvent.press(await screen.findByText('Dolo 650'));
      await fireEvent.changeText(await screen.findByTestId('line-qty'), '10');
      await fireEvent.changeText(screen.getByTestId('line-batch'), 'DL2611');
      await fireEvent.changeText(screen.getByTestId('line-expiry'), '022028');
      await fireEvent.press(screen.getByTestId('line-keep'));
      await fireEvent.press(await screen.findByText('Redmi 13C'));
      await fireEvent.changeText(await screen.findByTestId('line-imei'), '860000000000011');
      await fireEvent(screen.getByTestId('line-imei'), 'submitEditing');
      await fireEvent.changeText(screen.getByTestId('line-imei'), '860000000000029');
      await fireEvent(screen.getByTestId('line-imei'), 'submitEditing');
      await fireEvent.press(screen.getByTestId('line-keep'));
      await fireEvent.press(screen.getByTestId('new-purchase-save'));
      await waitFor(() => expect(calls.some((c) => c.url === '/purchases/bills' && c.method === 'POST')).toBe(true));
      expect(calls.find((c) => c.url === '/purchases/bills' && c.method === 'POST')?.data).toMatchObject({
        lines: [
          { item_id: 'i2', qty: '10', batches: [{ batch_no: 'DL2611', expiry: '2028-02-29' }] },
          { item_id: 'i3', qty: '2', serials: ['860000000000011', '860000000000029'] },
        ],
      });
    });

    it('saves a purchase order as a draft, never recorded', async () => {
      server((call) => (call.url === '/auth/me' ? ok({ ...ME, active_tenant: { features: ['orders'], words: {} } }) : call.url === '/purchases/orders' && call.method === 'POST' ? { status: 201, body: { data: { id: 'po9' } } } : call.url === '/purchases/orders/po9' ? ok({ ...BILL, id: 'po9', status: 'draft' }) : null));
      await renderApp({ signedIn: true });
      await fireEvent.press(await screen.findByTestId('tab-more'));
      await fireEvent.press(await screen.findByTestId('more-purchase-orders'));
      await fireEvent.press(await screen.findByTestId('purchases-new'));
      expect(await screen.findByText('New order')).toBeTruthy();
      expect(screen.queryByTestId('new-purchase-pay')).toBeNull();
      await pickSupplier();
      await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
      await fireEvent.press(await screen.findByTestId('line-keep'));
      await fireEvent.press(screen.getByTestId('new-purchase-save'));
      await waitFor(() => expect(calls.some((c) => c.url === '/purchases/orders' && c.method === 'POST')).toBe(true));
      expect(calls.some((c) => c.url?.includes('/record'))).toBe(false);
    });

    it('reads a strip’s MM/YYYY as the month’s last day', () => {
      expect(expiryDate('02/2028')).toBe('2028-02-29');
      expect(expiryDate('11/2027')).toBe('2027-11-30');
      expect(expiryDate('13/2027')).toBeNull();
    });
  });
});
