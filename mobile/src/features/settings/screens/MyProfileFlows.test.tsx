import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Appearance } from 'react-native';
import * as Keychain from 'react-native-keychain';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const BOOK = { id: 't2', membership_id: 'm2', name: 'Sharma Ledger', role: 'staff', is_default: false, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: 'khata' };
const ME = { ...SESSION, tenants: [SHOP, BOOK], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me' && call.method === 'PATCH') return ok({});
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([{ tenant_id: 't1', apps: ['shop', 'khata'] }, { tenant_id: 't2', apps: ['khata'] }]);
    if (call.url === '/memberships/m2' && call.method === 'PATCH') return ok({});
    if (call.url === '/auth/me/mobile') return ok({ challenge_id: 'ch1', expires_in: 300, retry_after: 60, code_length: 6, channel: 'whatsapp' });
    if (call.url === '/auth/me/mobile/confirm') return ok({});
    return apiError(404, 'not_found');
  });

const openMe = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-me'));
};

describe('Business · Your profile', () => {
  /** The website's page has these; the phone's had only name, mobile and look. */
  it('lists your businesses with your role, and sets which business and app open after sign-in', async () => {
    server();
    await openMe();
    const names = (await screen.findAllByTestId('me-business')).length;
    expect(names).toBe(2);
    expect(screen.getAllByTestId('me-business-role').map((n) => n.props.children)).toEqual(['Owner', 'Staff']);
    expect(await screen.findByText('Business · Patel Hardware')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('me-opens'));
    await fireEvent.press(await screen.findByTestId('me-opens-t2|khata'));
    await waitFor(() => expect(calls.find((c) => c.url === '/memberships/m2' && c.method === 'PATCH')?.data).toEqual({ is_default: true, primary_app: 'khata' }));
    expect(await screen.findByText('★ Sharma Ledger is now your Primary. It opens after you log in.')).toBeTruthy();
  });

  it('changes the language for the account, opens Signed-in devices, and signs out', async () => {
    server();
    await openMe();
    await fireEvent.press(await screen.findByTestId('me-language-hi'));
    await waitFor(() => expect(calls.find((c) => c.url === '/auth/me' && c.method === 'PATCH')?.data).toEqual({ locale: 'hi' }));
    // The app is rebuilt on a language change (Android keeps English widths otherwise), so it opens Home in Hindi.
    expect(await screen.findByTestId('screen-business-home')).toBeTruthy();
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-me'));
    await fireEvent.press(await screen.findByTestId('me-devices'));
    expect(await screen.findByTestId('screen-devices')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('devices-back'));
    await fireEvent.press(await screen.findByTestId('me-sign-out'));
    expect(await screen.findByTestId('login-mobile')).toBeTruthy();
  });

  it('saves your name to the account', async () => {
    server();
    await openMe();
    await fireEvent.changeText(await screen.findByTestId('me-name'), 'Akash Patel');
    await fireEvent.press(screen.getByTestId('me-save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/auth/me' && c.method === 'PATCH')?.data).toEqual({ full_name: 'Akash Patel' }));
  });

  /** Dev's two steps: a code to the NEW number, then the code. */
  it('changes the mobile number with a code sent to the new number', async () => {
    server();
    await openMe();
    await fireEvent.press(await screen.findByTestId('me-change-mobile'));
    await fireEvent.changeText(screen.getByTestId('me-new-mobile'), '9900011122');
    await fireEvent.press(screen.getByTestId('me-send-code'));
    await waitFor(() => expect(calls.find((c) => c.url === '/auth/me/mobile')?.data).toEqual({ mobile: '+919900011122' }));
    expect(await screen.findByText('We sent a code on WhatsApp to +91 99000 11122.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('me-code'), '123456');
    await waitFor(() => expect(calls.find((c) => c.url === '/auth/me/mobile/confirm')?.data).toEqual({ challenge_id: 'ch1', code: '123456' }));
  });

  /**
   * The website's Look: Light by default whatever the phone's own setting, Dark
   * only when chosen, and the choice kept on this phone for the next start.
   */
  it('opens Light, switches the whole app to Dark when chosen, and keeps it on the phone', async () => {
    const set = jest.spyOn(Appearance, 'setColorScheme');
    server();
    await openMe();
    await screen.findByTestId('me-look');
    expect(set).toHaveBeenLastCalledWith('light');
    await fireEvent.press(screen.getByTestId('me-look-dark'));
    await waitFor(() => expect(set).toHaveBeenLastCalledWith('dark'));
    expect(await Keychain.getGenericPassword({ service: 'yourkhata.theme' })).toMatchObject({ password: 'dark' });
    expect(calls.some((c) => c.method !== 'GET' && c.url.includes('theme'))).toBe(false); // the device's, not the account's
    await fireEvent.press(screen.getByTestId('me-look-light'));
    await waitFor(() => expect(set).toHaveBeenLastCalledWith('light'));
    set.mockRestore();
  });
});
