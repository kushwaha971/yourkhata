import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Sharma Kirana', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const row = (id: string, name: string, balance: string, over: Record<string, unknown> = {}) => ({
  id, name, display_code: null, mobile: '+919812345678', is_customer: true, is_supplier: false, balance, status: 'active', last_activity_at: null, collection_date: null, tags: [], ...over,
});
const LIST_META = (total: number) => ({ page: 1, page_size: 25, total, total_pages: 1, totals: { receivable: '48250.00', payable: '12800.00', count: total, over_limit: 0 }, has_any: true });
// `balance` is the Money Book's; `shop_balance` is the Shop's, which is this app's (DEC-019).
const DETAIL = { id: 'p1', name: 'Mehta Builders', mobile: '+919826011223', gstin: '23AAKFM4421B1Z6', balance: '0.00', shop_balance: '18000.00', credit_limit: '25000.00', is_customer: true, is_supplier: false };
const LINES = [
  { id: 'l2', direction: 'debit', amount: '16000.00', entry_date: '2026-12-02', entry_type: 'invoice', note: 'Invoice INV/26-27/0142', payment_mode: null, running_balance: '18000.00', status: 'posted', source: { type: 'sales_document', id: 'b142', number: 'INV/26-27/0142' } },
  { id: 'l1', direction: 'credit', amount: '10000.00', entry_date: '2026-11-28', entry_type: 'payment_in', note: 'Receipt RCT/26-27/0001', payment_mode: 'upi', running_balance: '2000.00', status: 'posted', source: { type: 'payment', id: 'r1', number: 'RCT/26-27/0001' } },
];

const server = (list: () => ReturnType<typeof ok> | ReturnType<typeof apiError> = () => ok([row('p1', 'Mehta Builders', '18000.00'), row('p2', 'Sunita Gupta', '-1200.00')], LIST_META(2))) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/parties') return list();
    if (call.url === '/parties/p1') return ok(DETAIL);
    if (call.url === '/parties/p1/ledger-entries' && call.method === 'GET') return ok(LINES, { next_cursor: null, has_more: false });
    if (call.url === '/payments' && call.method === 'POST') return { status: 201, body: { data: { id: 'r2', amount: '500.00' } } };
    return apiError(404, 'not_found');
  });

const openParties = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-parties'));
  return screen.findByTestId('screen-parties');
};

describe('Business · Parties', () => {
  /** The Parties tab said "opens on the website"; the phone now lists them, with the server's totals. */
  it('lists the parties with the whole filter’s totals and each side in the shop’s words', async () => {
    server();
    await openParties();
    expect(await screen.findByText('Mehta Builders')).toBeTruthy();
    // The tiles are meta.totals, never a sum of the page: ₹48,250 is not 18,000 + 0.
    expect(screen.getByText('₹48,250')).toBeTruthy();
    expect(screen.getByText('₹12,800')).toBeTruthy();
    expect(screen.getByText('to collect')).toBeTruthy();
    // A customer the shop owes is an ADVANCE, not "to pay".
    expect(screen.getByText('advance')).toBeTruthy();
    expect(calls.find((c) => c.url === '/parties')?.params).toMatchObject({ type: 'customer', page: 1 });
  });

  it('asks the server for suppliers, and for a balance filter chosen in the sheet', async () => {
    server();
    await openParties();
    await screen.findByText('Mehta Builders');
    await fireEvent.press(screen.getByTestId('parties-type-supplier'));
    await waitFor(() => expect(calls.some((c) => c.url === '/parties' && c.params?.type === 'supplier')).toBe(true));
    await fireEvent.press(screen.getByTestId('parties-filter'));
    const sheet = await screen.findByTestId('action-sheet');
    await fireEvent.press(within(sheet).getByTestId('parties-show-owes_me'));
    await waitFor(() => expect(calls.some((c) => c.url === '/parties' && c.params?.balance === 'owes_me' && c.params?.type === 'supplier')).toBe(true));
  });

  it('says so plainly when the server refuses the list, with a way to try again', async () => {
    server(() => apiError(500, 'server_error'));
    await openParties();
    expect(await screen.findByTestId('parties-error')).toBeTruthy();
    expect(screen.getByTestId('parties-retry')).toBeTruthy();
  });

  /**
   * The khata read the Money Book's book, so a ₹3,950 credit bill left the
   * party at ₹0 (Sales e2e, 5 Dec). It reads the Shop's: `book=shop`
   * everywhere, and the Shop's balance.
   */
  it('opens a party’s Shop khata: the Shop balance, the limit, and its bills and receipts with running balances', async () => {
    server();
    await openParties();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    expect(await screen.findByTestId('screen-party')).toBeTruthy();
    expect(await screen.findByTestId('party-balance')).toHaveTextContent('₹18,000');
    expect(calls.find((c) => c.url === '/parties/p1')?.params).toMatchObject({ book: 'shop' });
    expect(calls.find((c) => c.url === '/parties/p1/ledger-entries')?.params).toMatchObject({ book: 'shop' });
    expect(calls.find((c) => c.url === '/parties')?.params).toMatchObject({ book: 'shop' });
    expect(screen.getByText('Limit ₹25,000')).toBeTruthy();
    // In the shop's words, not the server's English note.
    expect(screen.getByText('Bill INV/26-27/0142')).toBeTruthy();
    expect(screen.getByText('Payment · UPI')).toBeTruthy();
    expect(screen.getByText('balance ₹2,000')).toBeTruthy();
    // Spaced as the web spaces it, not the raw +919826011223.
    expect(screen.getByText('+91 98260 11223 · 23AAKFM4421B1Z6')).toBeTruthy();
    // "You gave" is the Money Book's; the Shop's khata does not offer it.
    expect(screen.queryByTestId('party-gave')).toBeNull();
  });

  it('records Got money as a Shop receipt applied to the oldest bills, then reads the khata again', async () => {
    server();
    await openParties();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('party-got'));
    await screen.findByTestId('screen-party-entry');
    await fireEvent.press(screen.getByTestId('key-5'));
    await fireEvent.press(screen.getByTestId('key-0'));
    await fireEvent.press(screen.getByTestId('key-0'));
    const before = calls.filter((c) => c.url === '/parties/p1').length;
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(await screen.findByTestId('screen-party')).toBeTruthy();
    const post = calls.find((c) => c.url === '/payments' && c.method === 'POST');
    expect(post?.data).toMatchObject({ direction: 'in', amount: '500.00', party_id: 'p1', allocations: 'auto', bucket: 'shop', mode_breakup: [{ mode: 'cash', amount: '500.00' }] });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
    await waitFor(() => expect(calls.filter((c) => c.url === '/parties/p1').length).toBeGreaterThan(before));
  });

  it('shows the server’s refusal under the amount and stays on the form', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/parties') return ok([row('p1', 'Mehta Builders', '18000.00')], LIST_META(1));
      if (call.url === '/parties/p1') return ok(DETAIL);
      if (call.url === '/parties/p1/ledger-entries' && call.method === 'GET') return ok(LINES, { next_cursor: null, has_more: false });
      return apiError(400, 'validation_error', { amount: ['Enter an amount above zero.'] });
    });
    await openParties();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('party-got'));
    await fireEvent.press(await screen.findByTestId('key-9'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(await screen.findByTestId('entry-error')).toHaveTextContent('Enter an amount above zero.');
    expect(screen.getByTestId('screen-party-entry')).toBeTruthy();
  });
});
