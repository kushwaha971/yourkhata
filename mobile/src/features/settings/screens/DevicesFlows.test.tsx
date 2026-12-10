import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const THIS = { id: 's1', device_label: null, user_agent_summary: { browser: 'App', os: 'Android', device: 'phone' }, tenant: { name: 'Patel Hardware' }, last_used_at: '2026-12-05T10:00:00Z', is_current: true };
const LAPTOP = { id: 's2', device_label: 'Shop laptop', user_agent_summary: { browser: 'Chrome', os: 'Windows' }, tenant: null, last_used_at: null, created_at: '2026-12-01T18:45:00Z', ip_masked: '49.36.12.x', is_current: false };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/auth/sessions') return ok([THIS, LAPTOP]);
    if (call.url === '/auth/sessions/s2' && call.method === 'DELETE') return { status: 204, body: {} };
    return apiError(404, 'not_found');
  });

describe('Business · Devices', () => {
  it('lists the devices, marks this one, and logs another out after confirming', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-devices'));
    expect(await screen.findByText('App on Android')).toBeTruthy();
    expect(screen.getByText('This device')).toBeTruthy();
    await fireEvent.press(screen.getByText('Shop laptop'));
    await fireEvent.press(await screen.findByTestId('device-logout'));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await fireEvent.press(await screen.findByTestId('device-logout-confirm'));
    await waitFor(() => expect(calls.some((c) => c.url === '/auth/sessions/s2' && c.method === 'DELETE')).toBe(true));
  });

  /** This phone cannot log itself out from the list — dev sends you to Log out instead. */
  it('offers no Log out on this device', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-devices'));
    await fireEvent.press(await screen.findByText('App on Android'));
    expect(await screen.findByText('To sign out of this device, use Log out in the account menu.')).toBeTruthy();
    expect(screen.queryByTestId('device-logout')).toBeNull();
  });

  /**
   * Dev's caption: last used (date AND time, in India), the masked IP, then the
   * business; a never-used session falls back to when it signed in. The phone
   * had the UTC date only — 18:45 UTC on 1 Dec is 2 Dec, 12:15 am at the shop.
   */
  it('captions a device as the website does', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-devices'));
    expect(await screen.findByText(/2 Dec.*, 12:15 am · 49\.36\.12\.x$/)).toBeTruthy();
    expect(screen.getByText(/3:30 pm · Patel Hardware$/)).toBeTruthy();
  });
});
