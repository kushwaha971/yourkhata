import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { PEOPLE_META, renderApp, SESSION } from '../../../test/renderApp';

const row = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, membership_id: `m-${id}`, name, role: 'owner', is_default: false, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: '', ...over,
});
const TENANTS = [
  row('t1', 'Sharma Kirana Store'),
  row('t2', 'Gupta Finance', { role: 'lending_collector' }),
  row('t3', 'Vidya Library', { primary_app: 'library' }),
  row('t3', 'Verma Traders', { status: 'invited' }),
];
const ME = { ...SESSION, tenants: TENANTS, active_tenant_id: 't1', landing: { kind: 'choose_business' } };

const server = (switchAnswer?: () => ReturnType<typeof ok> | ReturnType<typeof apiError>) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/memberships/apps') return ok([{ tenant_id: 't1', apps: ['shop', 'khata'] }, { tenant_id: 't2', apps: ['lending'] }, { tenant_id: 't3', apps: ['library'] }]);
    if (call.url === '/library/home') return ok({ day: '2026-12-06', name: 'Vidya Library', seats: 0, seats_filled: 0, shifts: [], collected: '0.00', payments: 0, due_week: '0.00', due_week_students: 0, overdue: '0.00', overdue_students: 0, today: [], students: 0 });
    if (call.url?.startsWith('/lending/today')) return ok({ day: '2026-12-06', route_id: null, route: '', due: '0.00', collected: '0.00', short: '0.00', stops: [], stops_total: 0, stops_done: 0, to_visit: 0, not_paid: 0, book: {}, routes: [], name: 'Gupta Finance' });
    if (call.url === '/auth/switch-tenant')
      return switchAnswer?.() ?? ok({ ...ME, active_tenant_id: 't2', access_token: 'a2', refresh_token: 'r2' });
    if (call.url === '/moneybook/people') return ok([], PEOPLE_META(0));
    if (call.url === '/reports/dashboard') return ok({ tiles: {}, recent_activity: [], low_stock_items: [], first_use: {} });
    return apiError(404, 'not_found');
  });

const openHub = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-apps'));
  await fireEvent.press(await screen.findByTestId('apps-businesses'));
  return screen.findByTestId('screen-hub');
};

describe('the Apps hub', () => {
  it('lists your businesses with your role and app, the open one Current, and invitations apart', async () => {
    server();
    await openHub();
    expect(await screen.findByText('Owner · Business app')).toBeTruthy();
    expect(await screen.findByText('Feature role · Ledger app')).toBeTruthy();
    expect(screen.getByTestId('hub-current')).toHaveTextContent('Current');
    expect(screen.getByText('Verma Traders')).toBeTruthy();
    expect(screen.getByText('Invited')).toBeTruthy();
    expect(screen.getByText('My Money Book')).toBeTruthy();
  });

  /**
   * The screen moves only after the server has switched: moving first would
   * show one shop's name over another shop's data. The Ledger is not on the
   * phone yet, so it says so by name instead of opening something else.
   */
  /** Lending is on the phone now (6 Dec): its business opens Today's round, not the website. */
  it('switches on the server, then opens the Ledger app on the phone', async () => {
    server();
    await openHub();
    await fireEvent.press(await screen.findByText('Gupta Finance'));
    expect(await screen.findByTestId('screen-lending-today')).toBeTruthy();
    expect(calls.find((c) => c.url === '/auth/switch-tenant')?.data).toMatchObject({ tenant_id: 't2' });
  });

  /** Library is on the phone now (6 Dec): its business opens Library Home. */
  it('opens the Library app on the phone', async () => {
    server();
    await openHub();
    await fireEvent.press(await screen.findByText('Vidya Library'));
    expect(await screen.findByTestId('screen-library-home')).toBeTruthy();
    expect(calls.find((c) => c.url === '/auth/switch-tenant')?.data).toMatchObject({ tenant_id: 't3' });
  });

  /** A double tap landed before the busy state rendered and issued two switches. */
  it('switches once for a double tap', async () => {
    server();
    await openHub();
    const target = await screen.findByText('Gupta Finance');
    // Both taps inside one update: the second lands before the busy state renders.
    await act(async () => {
      fireEvent.press(target);
      fireEvent.press(target);
    });
    await screen.findByTestId('screen-lending-today');
    expect(calls.filter((c) => c.url === '/auth/switch-tenant')).toHaveLength(1);
  });

  it('stays on the hub and says so when the switch is refused', async () => {
    server(() => apiError(500, 'server_error'));
    await openHub();
    await fireEvent.press(await screen.findByText('Gupta Finance'));
    expect(await screen.findByTestId('snackbar')).toHaveTextContent('Could not open Gupta Finance. Try again.');
    expect(screen.getByTestId('screen-hub')).toBeTruthy();
  });

  /** The business already open is opened, not switched to again: no second token pair for nothing. */
  it('opens the Business app for the business already open, without a switch', async () => {
    server();
    await openHub();
    await fireEvent.press(await screen.findByText('Sharma Kirana Store'));
    expect(await screen.findByTestId('screen-business-home')).toBeTruthy();
    expect(calls.some((c) => c.url === '/auth/switch-tenant')).toBe(false);
  });

  it('goes back to Money Book', async () => {
    server();
    await openHub();
    await fireEvent.press(screen.getByTestId('hub-moneybook'));
    await waitFor(() => expect(screen.getByTestId('screen-moneybook')).toBeTruthy());
  });
});
