import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Sharma Kirana', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const ORDER = { id: 'po1', number: 'PO-0001', party: { id: 'p1', name: 'Meena', mobile: '9876543210' }, lines: [{ item_id: 'i1', name: 'Atta 5kg', qty: '2.000', rate: '250.00' }], list_text: 'atta 2', total: '500.00', status: 'to_pack', deliver_by: '2026-12-06T18:00:00', fulfil: 'home', pay: 'udhaar', invoice_id: null };
const BILL = { id: 'b1', number: 'INV-0009', status: 'issued', document_date: '2026-12-06', grand_total: '500.00', version: 1, party: { id: 'p1', name: 'Meena' }, lines: [] };

const server = (features = ['phone_orders']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/phone-orders' && call.method === 'GET') return ok([ORDER], { counts: { to_pack: 1, out: 0, delivered: 0 } });
    if (call.url === '/sales/phone-orders/read-list') return ok({ matched: [{ item_id: 'i1', name: 'Atta 5kg', qty: '2', rate: '250.00', from: 'atta 2' }], unmatched: ['jaggery'] });
    if (call.url === '/sales/phone-orders' && call.method === 'POST') return ok({ ...ORDER, id: 'po2', number: 'PO-0002' });
    if (call.url === '/sales/invoices' && call.method === 'POST') return ok({ ...BILL, status: 'draft' });
    if (call.url === '/sales/invoices/b1/issue') return ok(BILL);
    if (call.url?.startsWith('/sales/invoices/b1')) return ok(BILL);
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-phone-orders'));
  await screen.findByTestId('phone-order-row');
};

describe('Business · Phone orders', () => {
  it("shows the server's count on each stage and the order's line", async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByText('To pack · 1')).toBeTruthy();
    expect(screen.getByText('1 item · atta 5kg · By 6 pm · home · ₹500')).toBeTruthy();
  });

  /** The list a customer sent is read by the server; a piece it cannot match is asked about, not dropped. */
  it('reads a pasted list into items and saves the order', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('phone-new'));
    await fireEvent.changeText(await screen.findByTestId('phone-list'), 'atta 2, jaggery');
    await fireEvent.press(screen.getByTestId('phone-read'));
    expect(await screen.findByText('Find "jaggery"')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('phone-save'));
    await waitFor(() => {
      const post = calls.find((c) => c.method === 'POST' && c.url === '/sales/phone-orders')?.data as Record<string, unknown>;
      expect(post.lines).toEqual([{ item_id: 'i1', qty: '2' }]);
      expect(post).toMatchObject({ list_text: 'atta 2, jaggery', fulfil: 'home', pay: 'udhaar' });
    });
  });

  it('refuses an order with no items', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('phone-new'));
    await fireEvent.press(await screen.findByTestId('phone-save'));
    expect(await screen.findByText('Add at least one item.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url === '/sales/phone-orders')).toBe(false);
  });

  /** Making the bill is what sends the order out: the bill must name the order. */
  it('Make bill starts with the order lines and sends phone_order_id', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('phone-order-row'));
    await fireEvent.press(await screen.findByTestId('phone-bill'));
    expect(await screen.findByText('This bill is for phone order PO-0001.')).toBeTruthy();
    await fireEvent.press(await screen.findByTestId('new-bill-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/sales/invoices')?.data).toMatchObject({ party_id: 'p1', phone_order_id: 'po1', lines: [{ item_id: 'i1', qty: '2' }] }));
  });

  it('is not offered without the phone_orders feature', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-phone-orders')).toBeNull();
  });
});
