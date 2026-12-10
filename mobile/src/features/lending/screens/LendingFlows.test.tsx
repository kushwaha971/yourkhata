import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const ME = { ...SESSION, tenants: [{ id: 't2', membership_id: 'm2', name: 'Gupta Finance', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: 'lending' }], active_tenant_id: 't2', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't2', app: 'lending', path: '/lending' } };
const STOP = {
  id: 'l1', number: 'L-0112', borrower_id: 'b1', borrower: 'Ramu', mobile: '9876543210', work: 'Tea stall', route: 'Market', lent: '10000.00', charges: '2000.00', frequency: 'daily', count: 40,
  each: '300.00', starts_on: '2026-11-20', status: 'active', total: '12000.00', collected: '4200.00', late: '600.00', late_days: 2, due_today: '300.00', left: '7800.00', paid_count: 14,
  today: '300.00', late_at_start: '600.00', collected_today: '0.00', state: 'late', reason: '',
};
const ROUND = { day: '2026-12-06', route_id: null, route: '', due: '900.00', collected: '300.00', short: '0.00', stops: [STOP], stops_total: 3, stops_done: 1, to_visit: 2, not_paid: 0, book: {}, routes: [{ id: 'r1', name: 'Market' }], name: 'Gupta Finance' };
const DETAIL = {
  ...STOP, ends_on: '2026-12-29', closed_on: null, close_reason: '', days_to_go: 23,
  schedule: [{ seq: 15, due_on: '2026-12-05', amount: '300.00', paid: '0.00', state: 'late' }, { seq: 16, due_on: '2026-12-06', amount: '300.00', paid: '0.00', state: 'due' }],
  collections: [{ id: 'c1', amount: '300.00', mode: 'cash', collected_on: '2026-12-04', status: 'live', by: 'Akash' }],
  visits: [],
};
const BORROWER = { id: 'b1', name: 'Ramu', mobile: '9876543210', work: 'Tea stall', route_id: null, route: '', note: '', loans: 1, left: '7800.00', late: '600.00' };
const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/memberships/apps') return ok([{ tenant_id: 't2', apps: ['lending'] }]);
    if (call.url?.startsWith('/lending/today')) return ok(ROUND);
    if (call.url?.startsWith('/lending/loans/l1/collections?preview')) return ok({ collected: '5100.00', late: '0.00', late_days: 0, due_today: '0.00', left: '6900.00', days_to_go: 23 });
    if (call.url === '/lending/loans/l1/collections') return { status: 201, body: { data: {}, meta: { loan: { ...STOP, left: '6900.00' }, receipt: 'Received 900' } } };
    if (call.url === '/lending/loans/l1/not-paid') return ok({});
    if (call.url?.startsWith('/lending/loans?preview')) return ok({ to_collect: '12000.00', in_hand: '8000.00', earns: '2000.00', last_day: '2027-01-15', schedule: Array.from({ length: 40 }, (_, i) => ({ seq: i + 1, due_on: '2026-12-08', amount: '300.00' })) });
    if (call.url === '/lending/loans' && call.method === 'POST') return { status: 201, body: { data: { ...DETAIL, id: 'l9', number: 'L-0113' } } };
    if (call.url?.startsWith('/lending/loans?')) return ok([STOP]);
    if (call.url?.startsWith('/lending/borrowers') && call.method === 'GET' && call.url !== '/lending/borrowers/b1') return ok([BORROWER]);
    if (call.url === '/lending/borrowers/b1') return ok({ ...BORROWER, all_loans: [STOP] });
    if (call.url === '/lending/borrowers' && call.method === 'POST') return { status: 201, body: { data: { id: 'b2', name: (call.data as { name: string }).name } } };
    if (call.url === '/lending/routes' && call.method === 'GET') return ok([]);
    if (call.url === '/lending/routes' && call.method === 'POST') return { status: 201, body: { data: { id: 'r1', name: 'Market road' } } };
    if (call.url?.startsWith('/lending/remind')) return ok([STOP], { counts: { late: 1, due_today: 2, due_tomorrow: 0 } });
    if (call.url?.startsWith('/lending/messages/text')) return ok({ text: 'Ramu ji, ₹600 is late.', mobile: '9876543210' });
    if (call.url === '/lending/messages') return ok({});
    if (call.url === '/lending/settings' && call.method === 'GET') return ok({ sign_as: '', name: 'Gupta Finance', upi_id: '' });
    if (call.url === '/lending/settings' && call.method === 'PATCH') return ok({});
    if (call.url === '/lending/loans/l1') return ok(DETAIL);
    if (call.url === '/lending/collections/c1/remove') return ok({ ...DETAIL, collections: [{ ...DETAIL.collections[0], status: 'removed' }] });
    if (call.url === '/lending/loans/l1/close') return ok({ ...DETAIL, status: 'closed', close_reason: 'written_off', closed_on: '2026-12-06' });
    return apiError(404, 'not_found');
  });

describe('Lending · Today', () => {
  it("shows the round: collected of due, stops done, and a late stop with its amounts", async () => {
    server();
    await renderApp({ signedIn: true });
    expect(await screen.findByTestId('screen-lending-today')).toBeTruthy();
    expect(await screen.findByText('3 of 3 stops done'.replace('3 of', '1 of'))).toBeTruthy();
    expect(screen.getByText('To visit · 2')).toBeTruthy();
    expect(screen.getByText('Tea stall · L-0112 · ₹300 today · ₹600 late')).toBeTruthy();
  });

  /** Today + late is the default when they are behind: the collector takes it all in one tap. */
  it('Collect sends today + late, cash, today, and says what is left after', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('lending-collect'));
    expect((await screen.findByTestId('collect-amount')).props.value).toBe('900');
    expect(await screen.findByText(/^After this: · nothing late · ₹6,900 left on L-0112 · 23 days to go$/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('collect-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/lending/loans/l1/collections')?.data).toMatchObject({ amount: '900', mode: 'cash' }));
    expect(calls.find((c) => c.url === '/lending/loans/l1/collections')?.headers?.['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('Not paid sends the reason and the promised day', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('lending-not-paid'));
    await fireEvent.press(await screen.findByTestId('not-paid-reason-noMoney'));
    await fireEvent.press(screen.getByTestId('not-paid-save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/lending/loans/l1/not-paid')?.data).toMatchObject({ reason: 'No money today' }));
  });
});

describe('Lending · Loans and a loan', () => {
  const openLoan = async () => {
    await fireEvent.press(await screen.findByTestId('tab-loans'));
    await fireEvent.press(await screen.findByTestId('loan-row'));
    await screen.findByTestId('loan-left');
  };

  it("lists running loans and opens one with the server's figures and schedule", async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-loans'));
    expect(await screen.findByText('Ramu · L-0112')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('loan-row'));
    expect((await screen.findByTestId('loan-left')).props.children).toBe('₹7,800');
    expect(screen.getByTestId('loan-late').props.children).toBe('₹600');
    expect(screen.getAllByTestId('loan-schedule-row')).toHaveLength(2);
  });

  /** A loan that no longer exists says so and offers the way back, as on the website, instead of a Try again that can never work. */
  it('says a missing loan was not found, with a way back to loans', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/memberships/apps') return ok([{ tenant_id: 't2', apps: ['lending'] }]);
      if (call.url?.startsWith('/lending/today')) return ok(ROUND);
      if (call.url?.startsWith('/lending/loans?')) return ok([{ ...STOP, id: 'gone' }]);
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-loans'));
    await fireEvent.press(await screen.findByTestId('loan-row'));
    expect(await screen.findByText('This loan was not found.')).toBeTruthy();
    expect(screen.queryByTestId('loan-retry')).toBeNull();
    await fireEvent.press(screen.getByText('Back to loans'));
    expect(await screen.findByTestId('loan-row')).toBeTruthy();
  });

  /** A wrong collection is removed, never edited: the reason is asked for and sent. */
  it('removes the last collection with a reason', async () => {
    server();
    await renderApp({ signedIn: true });
    await openLoan();
    await fireEvent.press(screen.getByTestId('loan-more'));
    await fireEvent.press(await screen.findByTestId('loan-remove-last'));
    await fireEvent.changeText(await screen.findByTestId('loan-remove-reason'), 'wrong loan');
    await fireEvent.press(screen.getByTestId('loan-remove-confirm'));
    await waitFor(() => expect(calls.find((c) => c.url === '/lending/collections/c1/remove')?.data).toEqual({ reason: 'wrong loan' }));
  });

  it('writes off a loan with money left, after asking', async () => {
    server();
    await renderApp({ signedIn: true });
    await openLoan();
    await fireEvent.press(screen.getByTestId('loan-more'));
    await fireEvent.press(await screen.findByTestId('loan-write-off'));
    expect(await screen.findByText('₹7,800 will not be collected. This cannot be undone.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('loan-close-confirm'));
    await waitFor(() => expect(calls.find((c) => c.url === '/lending/loans/l1/close')?.data).toEqual({ reason: 'written_off' }));
  });
});

describe('Lending · Borrowers and a new loan', () => {
  it('adds a borrower with name, mobile and work', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-borrowers'));
    await screen.findByTestId('borrower-row');
    await fireEvent.press(screen.getByTestId('borrower-add'));
    await fireEvent.changeText(await screen.findByTestId('borrower-name'), 'Shyam');
    await fireEvent.changeText(screen.getByTestId('borrower-mobile'), '9876500000');
    await fireEvent.changeText(screen.getByTestId('borrower-work'), 'Vegetables');
    await fireEvent.press(screen.getByTestId('borrower-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/lending/borrowers')?.data).toEqual({ name: 'Shyam', mobile: '9876500000', work: 'Vegetables', route_id: null }));
  });

  /** The schedule is agreed before the money leaves: Save waits for the server's preview. */
  it('previews a new loan from the borrower page, then saves it', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-borrowers'));
    await fireEvent.press(await screen.findByTestId('borrower-row'));
    await fireEvent.press(await screen.findByTestId('borrower-new-loan'));
    await fireEvent.changeText(await screen.findByTestId('new-loan-lent'), '10000');
    await fireEvent.changeText(screen.getByTestId('new-loan-each'), '300');
    expect(await screen.findByText('₹8,000')).toBeTruthy();
    // The website's phone preview: the rule line, charges at start even at ₹0, and the borrower as the subtitle.
    expect(screen.getByTestId('new-loan-rule').props.children).toBe('40 collections of ₹300. Sundays skipped.');
    expect(screen.getByText('Charges taken at start')).toBeTruthy();
    expect(screen.getAllByText('Ramu').length).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId('new-loan-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/lending/loans')?.data).toMatchObject({ borrower_id: 'b1', lent: '10000', frequency: 'daily', count: 40, each: '300' }));
  });
});

describe('Lending · Routes, Messages, Settings', () => {
  const more = async (id: string) => {
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId(`more-${id}`));
  };

  it('adds a route', async () => {
    server();
    await renderApp({ signedIn: true });
    await more('routes');
    await fireEvent.changeText(await screen.findByTestId('route-name'), 'Market road');
    await fireEvent.press(screen.getByTestId('route-add'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/lending/routes')?.data).toEqual({ name: 'Market road' }));
  });

  /** The words are the server's, in the lender's name, and a step goes only to WhatsApp: nothing is sent by the app. */
  it("shows the late list with counts and the server's words for each borrower", async () => {
    server();
    await renderApp({ signedIn: true });
    await more('messages');
    expect(await screen.findByText('Late · 1')).toBeTruthy();
    expect(screen.getByText('Due today · 2')).toBeTruthy();
    expect((await screen.findByTestId('lending-message-text')).props.value).toBe('Ramu ji, ₹600 is late.');
    expect(screen.getByText('WhatsApp 1 of 1')).toBeTruthy();
  });

  it('saves the name on messages and the UPI ID', async () => {
    server();
    await renderApp({ signedIn: true });
    await more('settings');
    await fireEvent.changeText(await screen.findByTestId('lending-upi'), 'gupta@okaxis');
    await fireEvent.press(screen.getByTestId('lending-settings-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH' && c.url === '/lending/settings')?.data).toEqual({ sign_as: '', upi_id: 'gupta@okaxis' }));
  });
});
