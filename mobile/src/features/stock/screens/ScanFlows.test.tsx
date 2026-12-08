import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { NativeModules } from 'react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

/**
 * ADR-065 on the screens: the scan button appears only when the phone can
 * scan, a scanned IMEI is looked up at once, and a cancelled scan changes
 * nothing. The real Play services screen is checked by hand on a device.
 */
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = { ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Gupta Mobiles', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features: ['serials'], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const FOUND = { serial: '356938035643801', status: 'in_stock', item: { id: 'i1', name: 'Redmi 13C' }, warranty_until: null, returned: null, sale: null, purchase: null };

const scan = jest.fn();
beforeEach(() => {
  scan.mockReset();
  NativeModules.YkMedia = { canScan: jest.fn().mockResolvedValue(true), scan, pickPhoto: jest.fn() };
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/serials/356938035643801') return ok(FOUND);
    return apiError(404, 'not_found');
  });
});
afterAll(() => {
  delete NativeModules.YkMedia;
});

const open = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-find-imei'));
};

describe('Business · scanning with the camera', () => {
  it('looks up a scanned IMEI straight away, with no Find tap', async () => {
    scan.mockResolvedValue(' 356938035643801 ');
    await open();
    await fireEvent.press(await screen.findByTestId('imei-scan'));
    expect(await screen.findByText('Redmi 13C')).toBeTruthy();
    expect(screen.getByTestId('imei-input').props.value).toBe('356938035643801');
    expect(calls.filter((c) => c.url === '/serials/356938035643801')).toHaveLength(1);
  });

  it('changes nothing when the scan is cancelled', async () => {
    scan.mockResolvedValue(null);
    await open();
    await fireEvent.press(await screen.findByTestId('imei-scan'));
    await waitFor(() => expect(scan).toHaveBeenCalled());
    expect(screen.getByTestId('imei-input').props.value).toBe('');
    expect(calls.some((c) => c.url.startsWith('/serials/'))).toBe(false);
  });
});
