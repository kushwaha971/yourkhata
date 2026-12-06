import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const ME = { ...SESSION, tenants: [{ id: 't2', membership_id: 'm2', name: 'Gupta Finance', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: 'lending' }], active_tenant_id: 't2', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't2', app: 'lending', path: '/lending' } };
const STOP = {
  id: 'l1', number: 'L-0112', borrower_id: 'b1', borrower: 'Ramu', mobile: '9876543210', work: 'Tea stall', route: 'Market', lent: '10000.00', charges: '2000.00', frequency: 'daily', count: 40,
  each: '300.00', starts_on: '2026-11-20', status: 'open', total: '12000.00', collected: '4200.00', late: '600.00', late_days: 2, due_today: '300.00', left: '7800.00', paid_count: 14,
  today: '300.00', late_at_start: '600.00', collected_today: '0.00', state: 'late', reason: '',
};
const ROUND = { day: '2026-12-06', route_id: null, route: '', due: '900.00', collected: '300.00', short: '0.00', stops: [STOP], stops_total: 3, stops_done: 1, to_visit: 2, not_paid: 0, book: {}, routes: [{ id: 'r1', name: 'Market' }], name: 'Gupta Finance' };
const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/memberships/apps') return ok([{ tenant_id: 't2', apps: ['lending'] }]);
    if (call.url?.startsWith('/lending/today')) return ok(ROUND);
    if (call.url?.startsWith('/lending/loans/l1/collections?preview')) return ok({ collected: '5100.00', late: '0.00', late_days: 0, due_today: '0.00', left: '6900.00', days_to_go: 23 });
    if (call.url === '/lending/loans/l1/collections') return { status: 201, body: { data: {}, meta: { loan: { ...STOP, left: '6900.00' }, receipt: 'Received 900' } } };
    if (call.url === '/lending/loans/l1/not-paid') return ok({});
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
