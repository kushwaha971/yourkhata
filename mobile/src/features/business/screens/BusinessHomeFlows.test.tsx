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

const server = (dash: () => ReturnType<typeof ok> | ReturnType<typeof apiError> = () => ok(DASH)) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return dash();
    if (call.url === '/memberships/apps') return ok([]);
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

  it('says Items opens on the website, and a Home row opens its part with a way back', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-items'));
    expect(await screen.findByText('Items opens on the website for now')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('tab-home'));
    await fireEvent.press(await screen.findByTestId('home-row-low'));
    expect(await screen.findByTestId('web-part-back')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('web-part-back'));
    expect(await screen.findByTestId('screen-business-home')).toBeTruthy();
  });

  /** One shop's sales under another shop's name is what this screen must never show. */
  it('reads Home afresh after a switch to another business', async () => {
    server();
    await renderApp({ signedIn: true });
    await screen.findByText('₹18,420');
    await fireEvent.press(screen.getByTestId('home-switch'));
    await fireEvent.press(await screen.findByText('Gupta Store'));
    await screen.findByTestId('screen-business-home');
    expect(await screen.findByText('Gupta Store')).toBeTruthy();
    expect(calls.filter((c) => c.url === '/reports/dashboard').length).toBe(2);
  });
});
