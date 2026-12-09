import {
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = {
  id: 't1',
  membership_id: 'm1',
  name: 'Sharma Kirana',
  role: 'owner',
  is_default: true,
  status: 'active',
  tenant_status: 'active',
  onboarding_step: 4,
  primary_app: 'shop',
};
const ME = {
  ...SESSION,
  tenants: [SHOP],
  active_tenant_id: 't1',
  landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' },
};
const DASH = {
  tiles: { to_collect: { amount: '0.00' } },
  recent_activity: [],
  low_stock_items: [],
  first_use: { has_party: true, has_item: true, has_document: true },
};
const row = (
  id: string,
  name: string,
  balance: string,
  over: Record<string, unknown> = {},
) => ({
  id,
  name,
  display_code: null,
  mobile: '+919812345678',
  is_customer: true,
  is_supplier: false,
  balance,
  status: 'active',
  last_activity_at: null,
  collection_date: null,
  tags: [],
  ...over,
});
const LIST_META = (total: number) => ({
  page: 1,
  page_size: 25,
  total,
  total_pages: 1,
  totals: {
    receivable: '48250.00',
    payable: '12800.00',
    count: total,
    over_limit: 0,
  },
  has_any: true,
});
// `balance` is the Money Book's; `shop_balance` is the Shop's, which is this app's (DEC-019).
const DETAIL = {
  id: 'p1',
  name: 'Mehta Builders',
  mobile: '+919826011223',
  gstin: '23AAKFM4421B1Z6',
  balance: '0.00',
  shop_balance: '18000.00',
  credit_limit: '25000.00',
  is_customer: true,
  is_supplier: false,
};
const LINES = [
  {
    id: 'l2',
    direction: 'debit',
    amount: '16000.00',
    entry_date: '2026-12-02',
    entry_type: 'invoice',
    note: 'Invoice INV/26-27/0142',
    payment_mode: null,
    running_balance: '18000.00',
    status: 'posted',
    source: { type: 'sales_document', id: 'b142', number: 'INV/26-27/0142' },
  },
  {
    id: 'l1',
    direction: 'credit',
    amount: '10000.00',
    entry_date: '2026-11-28',
    entry_type: 'payment_in',
    note: 'Receipt RCT/26-27/0001',
    payment_mode: 'upi',
    running_balance: '2000.00',
    status: 'posted',
    source: { type: 'payment', id: 'r1', number: 'RCT/26-27/0001' },
  },
];

const server = (
  list: () => ReturnType<typeof ok> | ReturnType<typeof apiError> = () =>
    ok(
      [
        row('p1', 'Mehta Builders', '18000.00'),
        row('p2', 'Sunita Gupta', '-1200.00'),
      ],
      LIST_META(2),
    ),
) =>
  installFakeApi(call => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/parties') return list();
    if (call.url === '/parties/p1') return ok(DETAIL);
    if (call.url === '/parties/p1/ledger-entries' && call.method === 'GET')
      return ok(LINES, { next_cursor: null, has_more: false });
    if (call.url === '/payments' && call.method === 'POST')
      return { status: 201, body: { data: { id: 'r2', amount: '500.00' } } };
    return apiError(404, 'not_found');
  });

const openParties = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-parties'));
  return screen.findByTestId('screen-parties');
};

describe('Business · Parties', () => {
  /**
   * Customers is the website's /customers: one list, its type fixed, the count
   * line's figure the server's whole-filter total (never a page sum), and each
   * row's age, activity and action in the website's words.
   */
  it('lists customers as the website does: count line, chips with counts, late days, activity and Remind', async () => {
    server(() =>
      ok(
        [
          row('p1', 'Mehta Builders', '18000.00', {
            is_supplier: true,
            shop: {
              customer_balance: '18000.00',
              supplier_balance: '0.00',
              days_overdue: 12,
              last_activity_at: '2026-12-02T10:00:00+05:30',
              last_activity_kind: 'invoice',
            },
          }),
          row('p2', 'Sunita Gupta', '-1200.00', {
            shop: {
              customer_balance: '-1200.00',
              supplier_balance: '0.00',
              days_overdue: null,
              last_activity_at: null,
              last_activity_kind: null,
            },
          }),
        ],
        {
          ...LIST_META(2),
          shop_counts: { all: 40, owes: 12, advance: 3, late: 5 },
        },
      ),
    );
    await openParties();
    expect(await screen.findByText('Mehta Builders')).toBeTruthy();
    // ₹48,250 is meta.totals, not 18,000 + 0; "of 40" is shop_counts.all.
    expect(screen.getByTestId('parties-count-line')).toHaveTextContent(
      '₹48,250 to collect · Showing 2 of 40',
    );
    expect(screen.getByTestId('parties-quick-late')).toHaveTextContent(
      'Late · 5',
    );
    expect(screen.getByTestId('parties-quick-owes')).toHaveTextContent(
      'To collect · 12',
    );
    expect(screen.getByText(/12 days late · bill/)).toBeTruthy();
    expect(screen.getByText('Also a supplier')).toBeTruthy();
    // A customer the shop owes paid in advance; nobody to remind there.
    expect(screen.getByText('Paid you in advance')).toBeTruthy();
    expect(screen.getAllByTestId('party-remind')).toHaveLength(1);
    // No Customers/Suppliers toggle: they are two pages, as on the website.
    expect(screen.queryByTestId('parties-type-supplier')).toBeNull();
    expect(calls.find(c => c.url === '/parties')?.params).toMatchObject({
      type: 'customer',
      book: 'shop',
      status: 'active',
      ordering: 'oldest_due_on',
      page: 1,
    });
  });

  it('applies the filter sheet only on Show N, with the server counting the draft first', async () => {
    server();
    await openParties();
    await screen.findByText('Mehta Builders');
    await fireEvent.press(screen.getByTestId('parties-filter'));
    const sheet = await screen.findByTestId('action-sheet');
    await fireEvent.press(within(sheet).getByTestId('filter-late-over_30'));
    await fireEvent.press(within(sheet).getByTestId('filter-status-archived'));
    // Not applied yet: no list request carries it, only the one-row count does.
    await waitFor(() =>
      expect(
        calls.some(
          c =>
            c.url === '/parties' &&
            c.params?.page_size === 1 &&
            c.params?.late === 'over_30',
        ),
      ).toBe(true),
    );
    expect(
      calls.some(
        c =>
          c.url === '/parties' &&
          c.params?.page_size === 25 &&
          c.params?.late === 'over_30',
      ),
    ).toBe(false);
    await fireEvent.press(within(sheet).getByTestId('filters-apply'));
    await waitFor(() =>
      expect(
        calls.some(
          c =>
            c.url === '/parties' &&
            c.params?.page_size === 25 &&
            c.params?.late === 'over_30' &&
            c.params?.status === 'archived',
        ),
      ).toBe(true),
    );
  });

  it('opens Suppliers as its own page from More, with Pay on a supplier you owe', async () => {
    server(() =>
      ok(
        [
          row('s1', 'Gupta Traders', '-5400.00', {
            is_customer: false,
            is_supplier: true,
            shop: {
              customer_balance: '0.00',
              supplier_balance: '5400.00',
              days_overdue: 0,
              last_activity_at: null,
              last_activity_kind: null,
            },
          }),
        ],
        {
          ...LIST_META(1),
          totals: { receivable: '0.00', payable: '5400.00', count: 1 },
        },
      ),
    );
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-suppliers'));
    expect(await screen.findByTestId('screen-suppliers')).toBeTruthy();
    expect(await screen.findByTestId('parties-count-line')).toHaveTextContent(
      '₹5,400 to pay · 1 supplier',
    );
    await fireEvent.press(screen.getByTestId('party-pay'));
    expect(await screen.findByTestId('screen-party-entry')).toBeTruthy();
    expect(
      calls.find(c => c.url === '/parties' && c.params?.type === 'supplier'),
    ).toBeTruthy();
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
    expect(await screen.findByTestId('party-balance')).toHaveTextContent(
      '₹18,000',
    );
    expect(calls.find(c => c.url === '/parties/p1')?.params).toMatchObject({
      book: 'shop',
    });
    expect(
      calls.find(c => c.url === '/parties/p1/ledger-entries')?.params,
    ).toMatchObject({ book: 'shop' });
    expect(calls.find(c => c.url === '/parties')?.params).toMatchObject({
      book: 'shop',
    });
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
    const before = calls.filter(c => c.url === '/parties/p1').length;
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(await screen.findByTestId('screen-party')).toBeTruthy();
    const post = calls.find(c => c.url === '/payments' && c.method === 'POST');
    expect(post?.data).toMatchObject({
      direction: 'in',
      amount: '500.00',
      party_id: 'p1',
      allocations: 'auto',
      bucket: 'shop',
      mode_breakup: [{ mode: 'cash', amount: '500.00' }],
    });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
    await waitFor(() =>
      expect(calls.filter(c => c.url === '/parties/p1').length).toBeGreaterThan(
        before,
      ),
    );
  });

  it('shows the server’s refusal under the amount and stays on the form', async () => {
    installFakeApi(call => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/parties')
        return ok([row('p1', 'Mehta Builders', '18000.00')], LIST_META(1));
      if (call.url === '/parties/p1') return ok(DETAIL);
      if (call.url === '/parties/p1/ledger-entries' && call.method === 'GET')
        return ok(LINES, { next_cursor: null, has_more: false });
      return apiError(400, 'validation_error', {
        amount: ['Enter an amount above zero.'],
      });
    });
    await openParties();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('party-got'));
    await fireEvent.press(await screen.findByTestId('key-9'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(await screen.findByTestId('entry-error')).toHaveTextContent(
      'Enter an amount above zero.',
    );
    expect(screen.getByTestId('screen-party-entry')).toBeTruthy();
  });

  describe('Settle… (BP-08)', () => {
    const VERMA = row('p3', 'Verma Traders', '5000.00', {
      is_supplier: true,
      shop: { customer_balance: '5000.00', supplier_balance: '3000.00', days_overdue: 0, last_activity_at: null, last_activity_kind: null },
    });
    const FIGURES = {
      party: { id: 'p3', name: 'Verma Traders', is_customer: true, is_supplier: true, status: 'active' },
      customer_balance: '5000.00',
      supplier_balance: '3000.00',
      max_amount: '3000.00',
      documents: {
        invoices: [
          { document_id: 'i1', number: 'INV/1', document_date: '2026-12-01', amount_due: '1000.00' },
          { document_id: 'i2', number: 'INV/2', document_date: '2026-12-02', amount_due: '4000.00' },
        ],
        bills: [{ document_id: 'b1', number: 'PB/1', document_date: '2026-12-01', amount_due: '3000.00' }],
      },
      settlements: [],
    };
    const settleServer = (post: () => ReturnType<typeof ok> | ReturnType<typeof apiError>) =>
      installFakeApi(call => {
        if (call.url === '/auth/me') return ok(ME);
        if (call.url === '/reports/dashboard') return ok(DASH);
        if (call.url === '/memberships/apps') return ok([]);
        if (call.url === '/parties') return ok([VERMA, row('p1', 'Mehta Builders', '18000.00', { shop: { customer_balance: '18000.00', supplier_balance: '0.00', days_overdue: 3, last_activity_at: null, last_activity_kind: null } })], LIST_META(2));
        if (call.url === '/parties/p3') return ok({ ...DETAIL, id: 'p3', name: 'Verma Traders', shop_balance: '5000.00', is_supplier: true });
        if (call.url === '/parties/p3/ledger-entries' || call.url === '/parties/p1/ledger-entries') return ok([], { next_cursor: null, has_more: false });
        if (call.url === '/parties/p1') return ok(DETAIL);
        if (call.url === '/payments/shop-settlements' && call.method === 'GET') return ok(FIGURES);
        if (call.url === '/payments/shop-settlements' && call.method === 'POST') return post();
        return apiError(404, 'not_found');
      });

    /** A person owing both ways is offered Settle…, not Remind; the sheet previews and the server's figures decide. */
    it('offers Settle… only to someone owing both ways, previews both results and the bills, then settles once', async () => {
      settleServer(() => ({ status: 201, body: { data: { id: 's1', amount: '1500.00' } } }));
      await openParties();
      await screen.findByText('Verma Traders');
      expect(screen.getAllByTestId('party-settle')).toHaveLength(1); // Mehta owes one way: Remind
      expect(screen.getAllByTestId('party-remind')).toHaveLength(1);
      await fireEvent.press(screen.getByTestId('party-settle'));
      const amount = await screen.findByTestId('settle-amount');
      expect(amount.props.value).toBe('3000.00'); // the smaller balance
      expect(screen.getByTestId('settle-after')).toHaveTextContent('You will get ₹2,000 · You will give ₹0', { exact: false });
      fireEvent.changeText(amount, '4000');
      expect(await screen.findByTestId('settle-amount-error')).toHaveTextContent('You can settle up to ₹3,000, the smaller of the two.');
      fireEvent.changeText(amount, '1500');
      expect(await screen.findByTestId('settle-invoices')).toHaveTextContent('INV/1 ₹1,000 · INV/2 ₹500', { exact: false });
      expect(screen.getByTestId('settle-bills')).toHaveTextContent('PB/1 ₹1,500', { exact: false });
      await fireEvent.press(screen.getByTestId('settle-confirm'));
      expect(await screen.findByTestId('settle-result')).toHaveTextContent('Settled ₹1,500 for Verma Traders');
      const posts = calls.filter(c => c.url === '/payments/shop-settlements' && c.method === 'POST');
      expect(posts).toHaveLength(1);
      expect(posts[0]?.data).toMatchObject({ party_id: 'p3', amount: '1500', expected: { customer_balance: '5000.00', supplier_balance: '3000.00' } });
      expect(posts[0]?.headers['Idempotency-Key']).toBeTruthy();
    });

    /** The website's person page offers Settle too (`PartyDetailPageContent` onSettle), for someone in both lists. */
    it('offers Settle on the person page of someone who is both customer and supplier, and settles from there', async () => {
      settleServer(() => ({ status: 201, body: { data: { id: 's1', amount: '3000.00' } } }));
      await openParties();
      await fireEvent.press(await screen.findByText('Verma Traders'));
      await fireEvent.press(await screen.findByTestId('party-settle-both'));
      expect((await screen.findByTestId('settle-amount')).props.value).toBe('3000.00');
      await fireEvent.press(screen.getByTestId('settle-confirm'));
      expect(await screen.findByTestId('settle-result')).toHaveTextContent('Settled ₹3,000 for Verma Traders');
      expect(calls.filter(c => c.url === '/payments/shop-settlements' && c.method === 'POST')[0]?.data).toMatchObject({ party_id: 'p3' });
    });

    it('offers no Settle on the page of someone only in one list', async () => {
      settleServer(() => apiError(500, 'x'));
      await openParties();
      await fireEvent.press(await screen.findByText('Verma Traders'));
      await screen.findByTestId('party-settle-both');
      await fireEvent.press(screen.getByTestId('party-back'));
      await fireEvent.press(await screen.findByText('Mehta Builders'));
      await screen.findByTestId('party-name');
      expect(screen.queryByTestId('party-settle-both')).toBeNull();
    });

    /** Another phone moved a balance: show the new figures, never settle ones the merchant did not see. */
    it('shows the new figures when the balances changed elsewhere, and sends a new key next time', async () => {
      let n = 0;
      settleServer(() =>
        n++ === 0
          ? { status: 409, body: { error: { code: 'settlement_balances_changed', message: 'changed', details: { customer_balance: '5000.00', supplier_balance: '2000.00', max_amount: '2000.00' } } } }
          : { status: 201, body: { data: { id: 's1', amount: '2000.00' } } },
      );
      await openParties();
      await fireEvent.press(await screen.findByTestId('party-settle'));
      await screen.findByTestId('settle-amount');
      await fireEvent.press(screen.getByTestId('settle-confirm'));
      await waitFor(() => expect(screen.getByTestId('settle-amount').props.value).toBe('2000.00'));
      expect(screen.getByTestId('settle-supplier')).toHaveTextContent('₹2,000', { exact: false });
      expect(screen.queryByTestId('settle-result')).toBeNull();
      await fireEvent.press(screen.getByTestId('settle-confirm'));
      expect(await screen.findByTestId('settle-result')).toBeTruthy();
      const keys = calls.filter(c => c.url === '/payments/shop-settlements' && c.method === 'POST').map(c => c.headers['Idempotency-Key']);
      expect(keys).toHaveLength(2);
      expect(keys[0]).not.toBe(keys[1]);
    });
  });
});
