import { act, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { calls, installFakeApi, ok } from '../test/fakeApi';
import { renderApp, SESSION } from '../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Sharma Kirana', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };

let listeners: ((s: AppStateStatus) => void)[] = [];
const go = async (s: AppStateStatus) => act(async () => { listeners.forEach((l) => l(s)); });
const count = (url: string) => calls.filter((c) => c.url === url && c.method === 'GET').length;

beforeEach(() => {
  listeners = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, l) => {
    const fn = l as (s: AppStateStatus) => void;
    listeners.push(fn);
    return { remove: () => { listeners = listeners.filter((x) => x !== fn); } } as ReturnType<typeof AppState.addEventListener>;
  });
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/notifications/unread-count') return ok({ count: 1, by_category: {} });
    return { status: 404, body: { error: { code: 'not_found', message: 'not_found' } } };
  });
});
afterEach(() => jest.restoreAllMocks());

/**
 * "Using the website and the phone together": the website reads the session
 * again when its tab comes back after five idle minutes, and the bell's count
 * every minute and on coming back. The phone did neither — a role changed on
 * the website, or a new notification, waited for the next sign-in.
 */
describe('Coming back to the app', () => {
  it('reads the bell again on coming back, and the session only after five minutes away', async () => {
    await renderApp({ signedIn: true });
    await screen.findByTestId('home-bell');
    await waitFor(() => expect(count('/notifications/unread-count')).toBeGreaterThan(0));
    const bell = count('/notifications/unread-count');
    const me = count('/auth/me');

    await go('background');
    await go('active');
    await waitFor(() => expect(count('/notifications/unread-count')).toBe(bell + 1));
    expect(count('/auth/me')).toBe(me);

    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now + 6 * 60 * 1000);
    await go('background');
    await go('active');
    await waitFor(() => expect(count('/auth/me')).toBe(me + 1));
  });
});
