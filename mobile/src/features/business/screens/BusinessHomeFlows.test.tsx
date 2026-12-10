import { fireEvent, screen } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Sharma Kirana', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const OTHER = { ...SHOP, id: 't2', membership_id: 'm2', name: 'Gupta Store', is_default: false };
const ME = { ...SESSION, tenants: [SHOP, OTHER], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = {
  tiles: {
    today_sales: { amount: '18420.00', count: 23, yesterday_amount: '0' },
    to_collect: { amount: '42300.00' },
    overdue: { count: 3, amount: '12750.00' },
    low_stock: { count: 6, out_count: 1 },
  },
  recent_activity: [{ id: 'sale:1', type: 'sale', at: '2026-12-04T09:10:00Z', number: 'INV-0231', amount: '1240.00', party: { id: 'p1', name: 'Ramesh Kumar' }, source: { kind: 'sale', id: '1', party_id: 'p1' } }],
  low_stock_items: [{ id: 'i1', name: 'Toor dal' }, { id: 'i2', name: 'Sugar 1 kg' }],
  first_use: { has_party: true, has_item: true, has_document: true },
};

let NOTE_ROUTE = '/stock/low';
const server = (dash: () => ReturnType<typeof ok> | ReturnType<typeof apiError> = () => ok(DASH)) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return dash();
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/notifications/unread-count') return ok({ count: 2, by_category: {} });
    if (call.url === '/notifications' && call.method === 'GET')
      return ok(
        [
          { id: 'n1', type: 'low_stock', category: 'stock', severity: 'warning', title: '6 items are low on stock', body: 'Reorder before they run out.', count: 6, route: NOTE_ROUTE, params: {}, is_read: false, created_at: new Date(Date.now() - 5 * 60000).toISOString() },
          { id: 'n2', type: 'data_export_ready', category: 'system', severity: 'info', title: 'Your data download is ready', body: '', count: 1, route: '/settings/data', params: {}, is_read: true, created_at: '2026-12-01T09:00:00Z' },
        ],
        { next_cursor: null, has_more: false, unread_count: 1 }
      );
    if (call.url?.startsWith('/notifications/')) return ok({});
    if (call.url === '/auth/switch-tenant') return ok({ ...ME, active_tenant_id: 't2', access_token: 'a2', refresh_token: 'r2' });
    return apiError(404, 'not_found');
  });

describe('Business · Home', () => {
  it('opens a starred shop on its Home: name, today, the two tiles, what needs doing, the last bill', async () => {
    server();
    await renderApp({ signedIn: true });
    expect(await screen.findByTestId('screen-business-home')).toBeTruthy();
    expect(screen.getByText('Sharma Kirana')).toBeTruthy();
    expect(await screen.findByText('₹18,420')).toBeTruthy();
    expect(screen.getByText('23 bills')).toBeTruthy();
    expect(screen.getByText('₹42,300')).toBeTruthy();
    expect(screen.getByText('6 items running low')).toBeTruthy();
    expect(screen.getByText('Toor dal, Sugar 1 kg and 4 more')).toBeTruthy();
    expect(screen.getByText('3 dues are late')).toBeTruthy();
    expect(screen.getByText('INV-0231 · Ramesh Kumar')).toBeTruthy();
    expect(screen.getByText('2:40 pm')).toBeTruthy();
  });

  /** An omitted tile drawn as ₹0 is a figure the merchant would believe. */
  it('leaves out a tile the server left out', async () => {
    server(() => ok({ ...DASH, tiles: { to_collect: { amount: '500.00' } } }));
    await renderApp({ signedIn: true });
    expect(await screen.findByText('₹500')).toBeTruthy();
    expect(screen.queryByText('Sales today')).toBeNull();
    expect(screen.getByTestId('home-collect')).toBeTruthy();
  });

  /** A shop with nothing to collect was offered "Collect now", which led to an empty list (emulator). */
  it('offers Collect now only when there is something to collect', async () => {
    server(() => ok({ ...DASH, tiles: { to_collect: { amount: '0.00' } } }));
    await renderApp({ signedIn: true });
    expect(await screen.findByText('₹0')).toBeTruthy();
    expect(screen.queryByTestId('home-collect')).toBeNull();
  });

  it('says plainly when this role may not see Home', async () => {
    server(() => apiError(403, 'permission_denied'));
    await renderApp({ signedIn: true });
    expect(await screen.findByTestId('home-forbidden')).toBeTruthy();
  });

  /** Home's rows and shortcuts used to open a "use the website" page for screens the phone already had. */
  it('opens the phone’s own screen from a Home row and a shortcut, never the website page', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('home-row-low'));
    expect(await screen.findByTestId('screen-low-stock')).toBeTruthy();
    expect(screen.queryByTestId('web-part-back')).toBeNull();
  });

  /** One shop's sales under another shop's name is what this screen must never show. */
  it('reads Home afresh after a switch to another business', async () => {
    server();
    await renderApp({ signedIn: true });
    await screen.findByText('₹18,420');
    await fireEvent.press(screen.getByTestId('greeting-title'));
    await fireEvent.press(await screen.findByText('Gupta Store'));
    await screen.findByTestId('screen-business-home');
    expect(await screen.findByText('Gupta Store')).toBeTruthy();
    expect(calls.filter((c) => c.url === '/reports/dashboard').length).toBe(2);
  });

  /** Owner, 8 Dec: the greeting header — the person, the business in bold, and the bell with its unread dot. */
  it('greets the person, shows the business in bold, and the bell’s dot from the server’s unread count', async () => {
    server();
    await renderApp({ signedIn: true });
    await screen.findByTestId('screen-business-home');
    expect(screen.getByText('Sharma Kirana')).toBeTruthy();
    expect(screen.getByText(/^Good (morning|afternoon|evening)/)).toBeTruthy();
    expect(await screen.findByTestId('greeting-bell-dot')).toBeTruthy();
    expect(screen.queryByTestId('home-switch')).toBeNull();
  });

  it('opens Notifications from the bell; a tap marks it read and opens its screen', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('home-bell'));
    expect(await screen.findByText('6 items are low on stock')).toBeTruthy();
    expect(screen.getByText('5 min ago')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('notification-row-unread'));
    expect(calls.some((c) => c.url === '/notifications/n1/read' && c.method === 'POST')).toBe(true);
    expect(await screen.findByTestId('screen-low-stock')).toBeTruthy();
  });

  /**
   * "Payment due today" / "reminders failed" link to /ledger/reminders — the
   * udhaar book's (`balance`), never the Shop's customers who owe (DEC-019).
   * Owner, 10 Dec: the Money Book's Reminders.
   */
  it('opens a ledger-reminders alert in the Money Book\'s Reminders, not the Shop\'s customers', async () => {
    NOTE_ROUTE = '/ledger/reminders?bucket=today';
    try {
      server();
      await renderApp({ signedIn: true });
      await fireEvent.press(await screen.findByTestId('home-bell'));
      await fireEvent.press(await screen.findByTestId('notification-row-unread'));
      expect(await screen.findByTestId('screen-reminders')).toBeTruthy();
      expect(screen.queryByTestId('screen-parties')).toBeNull();
    } finally {
      NOTE_ROUTE = '/stock/low';
    }
  });

  it('opens your profile from the avatar', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('greeting-person'));
    expect(await screen.findByTestId('screen-my-profile')).toBeTruthy();
  });

  /**
   * From the Money Book the server's active business is NOT open on screen:
   * it must be one tap to open, not a tick that closes the sheet and leaves
   * the person where they were (emulator, 9 Dec: a staff member could not
   * reach the shop they were added to).
   */
  it('from the Money Book, the active business is offered to open, and opens', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('greeting-title'));
    await fireEvent.press(await screen.findByTestId('switch-all'));
    await fireEvent.press(await screen.findByTestId('hub-moneybook'));
    await fireEvent.press(await screen.findByTestId('greeting-title'));
    expect(screen.queryByTestId('switch-current')).toBeNull();
    const rows = await screen.findAllByTestId('switch-business');
    await fireEvent.press(rows[0]);
    expect(await screen.findByTestId('screen-business-home')).toBeTruthy();
  });

  /** A ▾ promises a pick in place: it opened a whole page instead (owner, 8 Dec). */
  it('opens the businesses in a sheet from ▾, the open one ticked, and the full page from its last row', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('greeting-title'));
    expect(await screen.findByTestId('switch-current')).toBeTruthy();
    expect(screen.getByTestId('switch-business')).toBeTruthy();
    expect(screen.getByTestId('screen-business-home')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('switch-all'));
    expect(await screen.findByTestId('screen-hub')).toBeTruthy();
  });
});
