import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const today = todayIst();
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id, kind: 'invoice', number: `INV/26-27/000${id}`, status: 'issued', party: { id: 'p1', name: 'Mehta Builders' }, walk_in_name: null,
  document_date: today, due_on: null, grand_total: '790.00', amount_paid: '0.00', amount_due: '790.00', is_overdue: false, ...over,
});
const LIST_META = { page: 1, page_size: 25, total: 2, total_pages: 1, totals: { count: 2, grand_total: '12400.00', amount_due: '790.00' }, tabs: {}, has_any: true };
const BILL = {
  ...row('1'), subtotal: '790.00', discount_amount: '0.00', cgst_total: '0.00', sgst_total: '0.00', igst_total: '0.00', cess_total: '0.00', round_off: '0.00',
  supplier: { gstin: null }, version: 2,
  lines: [{ id: 'l1', description: 'Ambuja Cement 50 kg', qty: '2.000', unit_code: 'BAG', unit_price: '395.00', line_total: '790.00' }],
};
const ITEM = { id: 'i1', name: 'Ambuja Cement 50 kg', unit: { code: 'BAG', allow_decimal: false }, selling_price: '395.00', tax_code: 'GST18', track_stock: true, on_hand: '40.000' };

type Reply = { status: number; body: unknown };
const server = (over: (call: Parameters<Parameters<typeof installFakeApi>[0]>[0]) => Reply | null = () => null) =>
  installFakeApi((call) => {
    const mine = over(call);
    if (mine) return mine;
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/invoices' && call.method === 'GET') return ok([row('1'), row('2', { party: null, status: 'paid', amount_paid: '840.00', amount_due: '0.00', grand_total: '840.00' })], LIST_META);
    if (call.url === '/sales/invoices' && call.method === 'POST') return { status: 201, body: { data: { ...BILL, id: 'd9', status: 'draft', version: 1 } } };
    if (call.url === '/sales/invoices/d9/issue') return ok({ ...BILL, id: 'd9', number: 'INV/26-27/0009' });
    if (call.url === '/sales/invoices/d9' || call.url === '/sales/invoices/1') return ok(call.url.endsWith('d9') ? { ...BILL, id: 'd9', number: 'INV/26-27/0009' } : BILL);
    if (call.url === '/items') return ok([ITEM]);
    if (call.url === '/parties') return ok([{ id: 'p1', name: 'Mehta Builders', balance: '0.00' }], { page: 1, total: 1, total_pages: 1 });
    if (call.url === '/payments') return { status: 201, body: { data: { id: 'r1' } } };
    return apiError(404, 'not_found');
  });

const openSales = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-sales'));
  return screen.findByTestId('screen-sales');
};

describe('Business · Sales', () => {
  /** The website's Bills: This month by default, the server's count / billed / due, a heading per day. */
  it('lists this month’s bills with the server’s totals, under a heading per day', async () => {
    server();
    await openSales();
    const totals = await screen.findByTestId('sales-totals');
    expect(totals).toHaveTextContent('This month · Bills 2 · Billed ₹12,400 · Due ₹790'); // meta.totals, not 790 + 840
    expect(screen.getAllByTestId('sales-day')[0]).toHaveTextContent('Today');
    expect(screen.getByText('Mehta Builders')).toBeTruthy();
    expect(screen.getByText('Quick sale')).toBeTruthy();
    expect(screen.queryByTestId('sales-day-' + today)).toBeNull(); // no day strip
    const first = calls.find((c) => c.url === '/sales/invoices')?.params;
    expect(first).toMatchObject({ book: 'shop', date_from: `${today.slice(0, 8)}01`, date_to: today });
    expect(first?.ordering).toBeUndefined();
  });

  /** Bills had no search at all; the website finds one by number, name or mobile. */
  it('searches by number, name or mobile, and the period comes from Filters only on Apply', async () => {
    server();
    await openSales();
    await screen.findByTestId('sales-totals');
    fireEvent.changeText(screen.getByTestId('sales-search'), 'INV/26-27/0002');
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/invoices' && c.params?.q === 'INV/26-27/0002')).toBe(true));
    const before = calls.length;
    await fireEvent.press(screen.getByTestId('sales-filter'));
    await fireEvent.press(await screen.findByText('Yesterday'));
    expect(calls.slice(before).some((c) => c.url === '/sales/invoices')).toBe(false); // a draft until Apply
    await fireEvent.press(screen.getByTestId('sales-filter-apply'));
    const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/invoices' && c.params?.date_from === yesterday && c.params?.date_to === yesterday && c.params?.q === 'INV/26-27/0002')).toBe(true));
  });

  /** The website's "Between dates" (`custom`): two days, no later than today, From not after To. */
  it('filters between two typed dates, refusing a bad date, a future one and a reversed pair before any request', async () => {
    server();
    await openSales();
    await screen.findByTestId('sales-totals');
    await fireEvent.press(screen.getByTestId('sales-filter'));
    const before = calls.length;
    await fireEvent.changeText(await screen.findByTestId('sales-from'), '31/02/2026');
    await fireEvent.changeText(screen.getByTestId('sales-to'), '05/12/2026');
    await fireEvent.press(screen.getByTestId('sales-filter-apply'));
    expect(await screen.findByTestId('sales-from-error')).toHaveTextContent('Enter a date like 05/12/2026.');
    await fireEvent.changeText(screen.getByTestId('sales-from'), '01/01/2099');
    expect(await screen.findByTestId('sales-from-error')).toHaveTextContent('This date has not come yet.');
    await fireEvent.changeText(screen.getByTestId('sales-from'), '06/12/2026');
    expect(await screen.findByTestId('sales-from-error')).toHaveTextContent('From must be on or before To.');
    expect(calls.slice(before).some((c) => c.url === '/sales/invoices')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('sales-from'), '1/12/2026');
    await fireEvent.press(screen.getByTestId('sales-filter-apply'));
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/invoices' && c.params?.date_from === '2026-12-01' && c.params?.date_to === '2026-12-05')).toBe(true));
    expect(await screen.findByTestId('sales-totals')).toHaveTextContent('01/12/2026 – 05/12/2026', { exact: false });
    // Reset goes back to This month and lets go of the dates.
    await fireEvent.press(screen.getByTestId('sales-filter'));
    expect((await screen.findByTestId('sales-from')).props.value).toBe('01/12/2026');
    await fireEvent.press(screen.getByTestId('sales-filter-reset'));
    await fireEvent.press(screen.getByTestId('sales-filter-apply'));
    await waitFor(() => expect(calls[calls.length - 1]?.params).toMatchObject({ date_from: `${today.slice(0, 8)}01`, date_to: today }));
  });

  it('a search that finds nothing says so and clears; a shop with no bill at all sees one button', async () => {
    let empty = false;
    let any = true;
    server((call) => (call.url === '/sales/invoices' && call.method === 'GET' && empty ? ok([], { ...LIST_META, total: 0, totals: { count: 0, grand_total: '0.00', amount_due: '0.00' }, has_any: any }) : null));
    await openSales();
    await screen.findByTestId('sales-totals');
    empty = true;
    fireEvent.changeText(screen.getByTestId('sales-search'), 'zzz');
    expect(await screen.findByTestId('sales-nomatch')).toBeTruthy();
    empty = false;
    await fireEvent.press(screen.getByTestId('sales-clear'));
    expect(await screen.findByTestId('sales-totals')).toBeTruthy();
  });

  it('opens a bill with its lines and the server’s total, and Got money starts at what is left', async () => {
    server();
    await openSales();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    expect(await screen.findByTestId('screen-bill')).toBeTruthy();
    expect(await screen.findByText('Ambuja Cement 50 kg')).toBeTruthy();
    expect(screen.getByText('2 × ₹395.00')).toBeTruthy();
    expect(screen.getByTestId('bill-total')).toHaveTextContent('₹790');
    await fireEvent.press(screen.getByTestId('bill-got'));
    expect(await screen.findByTestId('entry-amount')).toHaveTextContent('₹790');
  });

  /** More than the bill owes would leave money with nowhere to go: refused on the phone. */
  it('refuses more than is left on the bill, then posts a receipt allocated to it', async () => {
    server();
    await openSales();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('bill-got'));
    await fireEvent.press(await screen.findByTestId('key-0'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    expect(await screen.findByTestId('entry-error')).toHaveTextContent('Only ₹790 is left on this bill.');
    expect(calls.some((c) => c.url === '/payments')).toBe(false);
    await fireEvent.press(screen.getByTestId('key-del'));
    await fireEvent.press(screen.getByTestId('entry-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/payments')).toBe(true));
    const pay = calls.find((c) => c.url === '/payments');
    expect(pay?.data).toMatchObject({ direction: 'in', party_id: 'p1', amount: '790.00', allocations: [{ document_type: 'sales_document', document_id: '1', amount: '790.00' }] });
    expect(pay?.headers['Idempotency-Key']).toBeTruthy();
  });

  /** A walk-in bill must be paid in full, and only the server knows the full amount: draft, then issue with its total. */
  it('saves a walk-in bill as a draft, then issues it paid with the server’s own total', async () => {
    server();
    await openSales();
    await screen.findByTestId('sales-totals');
    await fireEvent.press(screen.getByTestId('sales-new'));
    await screen.findByTestId('screen-new-bill');
    await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
    await fireEvent.press(screen.getByTestId('bill-dock-more'));
    expect(screen.getByTestId('bill-dock-qty')).toHaveTextContent('2');
    await fireEvent.press(screen.getByTestId('bill-dock-add'));
    expect(screen.getByTestId('new-bill-save')).toHaveTextContent('Save bill · ₹790');
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    expect(await screen.findByTestId('screen-bill')).toBeTruthy();
    const draft = calls.find((c) => c.url === '/sales/invoices' && c.method === 'POST');
    expect(draft?.data).toMatchObject({ party_id: null, document_date: today, lines: [{ item_id: 'i1', qty: '2' }] });
    expect((draft?.data as { client_draft_key?: string }).client_draft_key).toBeTruthy();
    const issue = calls.find((c) => c.url === '/sales/invoices/d9/issue');
    expect(issue?.data).toMatchObject({ payment: { mode_breakup: [{ mode: 'cash', amount: '790.00' }] } });
    expect(issue?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('puts a party’s bill on khata — no payment — and the same keys are sent again on a retry', async () => {
    let fail = true;
    server((call) => {
      if (call.url === '/sales/invoices/d9/issue' && fail) {
        fail = false;
        return apiError(500, 'server_error');
      }
      return null;
    });
    await openSales();
    await screen.findByTestId('sales-totals');
    await fireEvent.press(screen.getByTestId('sales-new'));
    await fireEvent.press(await screen.findByTestId('new-bill-party'));
    const sheet = await screen.findByTestId('action-sheet');
    await fireEvent.press(await within(sheet).findByText('Mehta Builders'));
    expect(screen.getByTestId('new-bill-pay-khata')).toBeSelected();
    await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
    await fireEvent.press(screen.getByTestId('bill-dock-add'));
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    expect(await screen.findByTestId('new-bill-error')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    expect(await screen.findByTestId('screen-bill')).toBeTruthy();
    const drafts = calls.filter((c) => c.url === '/sales/invoices' && c.method === 'POST');
    const issues = calls.filter((c) => c.url === '/sales/invoices/d9/issue');
    expect(drafts[0].data).toMatchObject({ party_id: 'p1' });
    expect((drafts[1].data as { client_draft_key: string }).client_draft_key).toBe((drafts[0].data as { client_draft_key: string }).client_draft_key);
    expect(issues[1].headers['Idempotency-Key']).toBe(issues[0].headers['Idempotency-Key']);
    expect((issues[1].data as { payment?: unknown }).payment).toBeUndefined();
  });

  it('says so plainly when the server refuses the list, with a way to try again', async () => {
    server((call) => (call.url === '/sales/invoices' && call.method === 'GET' ? (apiError(500, 'server_error')) : null));
    await openSales();
    expect(await screen.findByTestId('sales-error')).toBeTruthy();
    expect(screen.getByTestId('sales-retry')).toBeTruthy();
  });

  describe('Return items (credit note)', () => {
    const NOTE = { id: 'cn1', kind: 'credit_note', number: 'CN/26-27/0001', status: 'issued', grand_total: '395.00', version: 1, lines: [] };
    const openBill = async () => {
      await openSales();
      await fireEvent.press(await screen.findByText('Mehta Builders'));
      await fireEvent.press(await screen.findByTestId('bill-return'));
      await fireEvent.changeText(await screen.findByTestId('credit-qty-l1'), '1');
    };

    /** The web's credit note had no way in on the phone: a return started and ended on the website. */
    it('keeps the credit on the khata in one request, against the bill line, with the reason and restock', async () => {
      server((call) => (call.url?.startsWith('/sales/credit-notes') ? { status: 201, body: { data: NOTE } } : null));
      await openBill();
      await fireEvent.press(screen.getByTestId('credit-issue'));
      await waitFor(() => expect(calls.some((c) => c.url === '/sales/credit-notes?issue=true')).toBe(true));
      const post = calls.find((c) => c.url === '/sales/credit-notes?issue=true');
      expect(post?.data).toMatchObject({ against_id: '1', reason: 'sales_return', restock: true, settlement: 'hold_advance', lines: [{ against_line_id: 'l1', qty: '1' }] });
      expect(post?.headers['Idempotency-Key']).toBeTruthy();
    });

    it('refuses more than the line has left to bring back, before any request', async () => {
      server();
      await openBill();
      await fireEvent.changeText(screen.getByTestId('credit-qty-l1'), '3');
      expect(await screen.findByText('Up to 2')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('credit-issue'));
      expect(calls.some((c) => c.url?.startsWith('/sales/credit-notes'))).toBe(false);
    });

    /** A refund of money the bill never received would be a gift: the bill's own due absorbs it first. */
    it('hands back only what the bill’s due does not absorb, priced by the server', async () => {
      server((call) => {
        if (call.url === '/sales/credit-notes' && call.method === 'POST') return { status: 201, body: { data: { ...NOTE, status: 'draft' } } };
        if (call.url === '/sales/credit-notes/cn1' && call.method === 'PATCH') return ok({ ...NOTE, status: 'draft', version: 2 });
        if (call.url === '/sales/credit-notes/cn1/issue') return ok(NOTE);
        return null;
      });
      await openBill();
      await fireEvent.press(screen.getByText('Refund now'));
      await fireEvent.press(screen.getByTestId('credit-issue'));
      await waitFor(() => expect(calls.some((c) => c.url === '/sales/credit-notes/cn1/issue')).toBe(true));
      // ₹395 back against ₹790 still due: nothing is refunded, the credit is held.
      expect(calls.find((c) => c.method === 'PATCH')?.data).toMatchObject({ settlement: 'hold_advance', version: 1 });
      expect(calls.find((c) => c.url === '/sales/credit-notes/cn1/issue')?.data).toEqual({ version: 2 });
    });

    it('refunds a quick sale’s return in full, the server’s total', async () => {
      server((call) => {
        if (call.url === '/sales/invoices/1') return ok({ ...BILL, party: null, status: 'paid', amount_paid: '790.00', amount_due: '0.00' });
        if (call.url === '/sales/credit-notes' && call.method === 'POST') return { status: 201, body: { data: { ...NOTE, status: 'draft' } } };
        if (call.url === '/sales/credit-notes/cn1/issue') return ok(NOTE);
        return null;
      });
      await openBill();
      expect(screen.queryByTestId('credit-settlement')).toBeNull();
      await fireEvent.press(screen.getByTestId('credit-issue'));
      await waitFor(() => expect(calls.some((c) => c.url === '/sales/credit-notes/cn1/issue')).toBe(true));
      expect(calls.find((c) => c.url === '/sales/credit-notes/cn1/issue')?.data).toMatchObject({ version: 1, refund: { mode_breakup: [{ mode: 'cash', amount: '395.00' }] } });
    });
  });

  /** A converted estimate lands as a DRAFT bill, and the phone could neither change nor issue it. */
  it('edits a draft bill keeping the quoted rate, saves it with its version, then issues it on khata', async () => {
    const DRAFT = { ...BILL, status: 'draft', number: null, version: 4, lines: [{ ...BILL.lines[0], item_id: 'i1', unit_price: '380.00' }] };
    server((call) => {
      if (call.url === '/sales/invoices/1' && call.method === 'GET') return ok(DRAFT);
      if (call.url === '/sales/invoices/1' && call.method === 'PATCH') return ok({ ...DRAFT, version: 5, grand_total: '1140.00' });
      if (call.url === '/sales/invoices/1/issue') return ok({ ...BILL, number: 'INV/26-27/0011', grand_total: '1140.00' });
      return null;
    });
    await openSales();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('bill-edit'));
    expect(await screen.findByText('Ambuja Cement 50 kg')).toBeTruthy();
    await fireEvent.press(screen.getAllByTestId('new-bill-line')[0]);
    await fireEvent.press(screen.getByTestId('bill-dock-more'));
    await fireEvent.press(screen.getByTestId('bill-dock-add'));
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/invoices/1/issue')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.data).toEqual({ version: 4, party_id: 'p1', lines: [{ item_id: 'i1', qty: '3', unit_price: '380.00' }] });
    const issue = calls.find((c) => c.url === '/sales/invoices/1/issue');
    expect(issue?.data).toEqual({ version: 5 });
    expect(issue?.headers['Idempotency-Key']).toBeTruthy();
    expect(calls.some((c) => c.url === '/sales/invoices' && c.method === 'POST')).toBe(false);
  });

  /** A draft saved on another device meanwhile: the website asks Keep mine / Use server version; the phone showed a bare error. */
  it('asks what to do when the draft was changed elsewhere: keep mine saves over it, use server reads it again', async () => {
    const DRAFT = { ...BILL, status: 'draft', number: null, version: 4, lines: [{ ...BILL.lines[0], item_id: 'i1', unit_price: '380.00' }] };
    let patches = 0;
    server((call) => {
      if (call.url === '/sales/invoices/1' && call.method === 'GET') return ok(DRAFT);
      if (call.url === '/sales/invoices/1' && call.method === 'PATCH') {
        patches += 1;
        return patches <= 2 ? apiError(409, 'stale_version', { current_version: 7 }) : ok({ ...DRAFT, version: 8, grand_total: '1140.00' });
      }
      if (call.url === '/sales/invoices/1/issue') return ok({ ...BILL, number: 'INV/26-27/0011', grand_total: '1140.00' });
      return null;
    });
    await openSales();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('bill-edit'));
    await screen.findByText('Ambuja Cement 50 kg');
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    expect(await screen.findByText('This draft was changed on another device.')).toBeTruthy();
    const gets = calls.filter((c) => c.url === '/sales/invoices/1' && c.method === 'GET').length;
    await fireEvent.press(screen.getByTestId('bill-conflict-server'));
    await waitFor(() => expect(calls.filter((c) => c.url === '/sales/invoices/1' && c.method === 'GET').length).toBe(gets + 1));
    await fireEvent.press(await screen.findByTestId('new-bill-save'));
    await fireEvent.press(await screen.findByTestId('bill-conflict-keep'));
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/invoices/1/issue')).toBe(true));
    expect(calls.filter((c) => c.method === 'PATCH').map((c) => (c.data as { version?: number }).version)).toEqual([4, 4, 7]);
    expect(calls.find((c) => c.url === '/sales/invoices/1/issue')?.data).toEqual({ version: 8 });
  });

  /** The phone dropped drafts from Bills; the website lists them and opens one in the editor (`/edit`). */
  it('lists a saved draft as Draft, with no number, and opens it straight in the editor', async () => {
    const DRAFT = { ...BILL, id: 'd5', status: 'draft', number: null, version: 2, lines: [{ ...BILL.lines[0], item_id: 'i1' }] };
    server((call) => {
      if (call.url === '/sales/invoices' && call.method === 'GET') return ok([row('5', { id: 'd5', status: 'draft', number: null, party: { id: 'p2', name: 'Sharma Paints' } }), row('1')], LIST_META);
      if (call.url === '/sales/invoices/d5') return ok(DRAFT);
      return null;
    });
    await openSales();
    const draft = (await screen.findAllByTestId('bill-row'))[0];
    expect(draft).toHaveTextContent('Sharma Paints', { exact: false });
    expect(draft).toHaveTextContent('Draft', { exact: false });
    expect(draft).not.toHaveTextContent('null', { exact: false });
    expect(screen.getAllByText('Draft')).toHaveLength(1); // the badge, not a second line saying it again
    await fireEvent.press(screen.getByText('Sharma Paints'));
    expect(await screen.findByText('Ambuja Cement 50 kg')).toBeTruthy();
    expect(screen.getByTestId('new-bill-save')).toBeTruthy();
    expect(screen.queryByTestId('bill-edit')).toBeNull(); // not the bill page
  });

  /** Dev's Exchange (G6): a clothes shop swapped sizes on the website only. */
  it('exchanges one back for one out at the server’s figures, keyed once', async () => {
    server((call) => {
      if (call.url === '/auth/me') return ok({ ...ME, active_tenant: { features: ['variants'], words: {} } });
      if (call.url === '/sales/exchanges/preview') return ok({ goes_out: '395.00', comes_back: '395.00', to_pay: '0.00', credit_left: '0.00' });
      if (call.url === '/sales/exchanges') return { status: 201, body: { data: { credit_note: { id: 'cn1', number: 'CN/26-27/0001' }, invoice: { id: 'd9', number: 'INV/26-27/0009' } } } };
      return null;
    });
    await openSales();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('bill-exchange'));
    await fireEvent.press(await screen.findByTestId('exchange-back-more'));
    await fireEvent.press((await screen.findAllByTestId('exchange-item'))[0]);
    await fireEvent.press(screen.getByTestId('exchange-dock-add'));
    expect(await screen.findByText('Nothing to pay')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('exchange-done'));
    await waitFor(() => expect(calls.some((c) => c.url === '/sales/exchanges')).toBe(true));
    const made = calls.find((c) => c.url === '/sales/exchanges');
    expect(made?.data).toEqual({ against_id: '1', returns: [{ against_line_id: 'l1', qty: '1' }], lines: [{ item_id: 'i1', qty: '1' }] });
    expect(made?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('does not offer Exchange to a shop that sells no sizes', async () => {
    server();
    await openSales();
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    expect(await screen.findByTestId('bill-return')).toBeTruthy();
    expect(screen.queryByTestId('bill-exchange')).toBeNull();
  });
});
