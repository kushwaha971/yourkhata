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
    if (call.url === '/parties') return ok([{ id: 'p1', name: 'Mehta Builders', balance: '0.00' }], { page: 1, total: 1, total_pages: 1 });
    if (call.url === '/items') return ok([{ id: 'i1', name: 'Ambuja Cement 50 kg', unit: { code: 'BAG', allow_decimal: false }, selling_price: '395.00', tax_code: 'GST18', on_hand: '40.000' }]);
    if (call.url === '/sales/estimates' && call.method === 'POST') return { status: 201, body: { data: { ...EST, status: 'draft', number: null } } };
    if (call.url === '/sales/estimates') return ok([EST, { ...EST, id: 'e2', status: 'draft', number: null, party: { id: 'p2', name: 'Draft Traders' } }], { page: 1, total_pages: 1, total: 1, totals: { count: 1, grand_total: '790.00' }, tabs: { sent: 1 } });
    if (call.url === '/sales/estimates/e2') return ok({ ...EST, id: 'e2', status: 'draft', number: null });
    if (call.url === '/sales/estimates/e2/mark-sent') return ok({ ...EST, id: 'e2' });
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

  /** Dev's "New estimate": the phone could open an estimate but never write one. */
  it('writes a new estimate as a draft the server prices, then opens it', async () => {
    server();
    await openMore();
    await fireEvent.press(await screen.findByTestId('more-estimates'));
    await fireEvent.press(await screen.findByTestId('flow-new'));
    expect(await screen.findByText('New estimate')).toBeTruthy();
    expect(screen.queryByTestId('new-bill-pay')).toBeNull();
    await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
    await fireEvent.press(screen.getByTestId('bill-dock-add'));
    expect(screen.getByTestId('new-bill-save')).toHaveTextContent('Save draft · ₹395');
    // A quote goes to someone: Walk-in is refused before anything is sent.
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    expect(await screen.findByText('Choose a saved customer')).toBeTruthy();
    expect(calls.some((c) => c.url === '/sales/estimates' && c.method === 'POST')).toBe(false);
    await fireEvent.press(screen.getByTestId('new-bill-party'));
    await fireEvent.press((await screen.findAllByTestId('bill-party-option'))[0]);
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/estimates' && c.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.url === '/sales/estimates' && c.method === 'POST');
    expect(post?.data).toMatchObject({ party_id: 'p1', lines: [{ item_id: 'i1', qty: '1' }] });
    expect((post?.data as { client_draft_key?: string }).client_draft_key).toBeTruthy();
    expect(calls.some((c) => c.url?.includes('/issue'))).toBe(false);
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/estimates/e1' && c.method === 'GET')).toBe(true));
  });

  /** The server converts only a sent, accepted or expired estimate: Convert on a draft was a 409 every time. */
  it('offers a draft estimate Edit and Mark sent, never Convert, and sends it with its version', async () => {
    server();
    await openMore();
    await fireEvent.press(await screen.findByTestId('more-estimates'));
    await fireEvent.press(await screen.findByText('Draft Traders'));
    expect(await screen.findByTestId('flow-doc-send')).toBeTruthy();
    expect(screen.getByTestId('flow-doc-edit')).toBeTruthy();
    expect(screen.queryByTestId('flow-doc-convert')).toBeNull();
    expect(screen.queryByTestId('flow-doc-accept')).toBeNull();
    await fireEvent.press(screen.getByTestId('flow-doc-send'));
    await waitFor(() => expect(calls.find((c) => c.url === '/sales/estimates/e2/mark-sent')?.data).toMatchObject({ version: 3 }));
  });
});
