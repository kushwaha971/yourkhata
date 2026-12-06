import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Gupta Mobiles', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const FOUND = { serial: '356938035643801', status: 'sold', item: { id: 'i1', name: 'Redmi 13C' }, warranty_until: null, returned: null,
  sale: { id: 'b1', number: 'INV-0003', date: '2026-12-01', customer: { name: 'Ramesh', mobile: '9876543210' } }, purchase: { id: 'p1', number: 'PB-0001', date: '2026-11-20', supplier: { name: 'Xiaomi Dist', mobile: null } } };
const server = (features = ['serials']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/serials/356938035643801') return ok(FOUND);
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-find-imei'));
};

describe('Business · Find by IMEI', () => {
  it('finds a sold phone with its customer, bill and supplier, spaces ignored', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.changeText(await screen.findByTestId('imei-input'), '3569 3803 5643 801');
    await fireEvent.press(screen.getByTestId('imei-find'));
    expect(await screen.findByText('Redmi 13C')).toBeTruthy();
    expect(calls.some((c) => c.url === '/serials/356938035643801')).toBe(true);
    expect(screen.getByText('Ramesh · 9876543210')).toBeTruthy();
    expect(screen.getByTestId('imei-bought').props.children).toMatch(/^Xiaomi Dist · PB-0001 · /);
    expect(screen.getByTestId('imei-open-bill')).toBeTruthy();
  });

  it('says plainly when no phone has the number', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.changeText(await screen.findByTestId('imei-input'), '111');
    await fireEvent.press(screen.getByTestId('imei-find'));
    await waitFor(() => expect(screen.getByText('No phone with 111')).toBeTruthy());
  });

  it('is not offered without serials', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-find-imei')).toBeNull();
  });
});
