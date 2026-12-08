import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Sharma Medical', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const me = (features: string[]) => ({ ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ROWS = [
  { id: 'b1', date: '2026-12-05', number: 'INV/26-27/0040', customer: 'Ramesh Kumar', medicines: [{ name: 'Azithral 500', schedule: 'H', qty: '1.000', unit_code: 'STRIP' }], doctor: 'Dr. Mehta', patient: 'Sunita' },
  { id: 'b2', date: '2026-12-06', number: 'INV/26-27/0041', customer: null, medicines: [{ name: 'Alprax 0.25', schedule: 'H1', qty: '2.000', unit_code: 'STRIP' }], doctor: null, patient: null },
];

const server = (features: string[]) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/reports/schedule-h') return ok(ROWS, { counts: { bills: 2, without_doctor: 1 } });
    return apiError(404, 'not_found');
  });

const openReports = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-reports'));
};

describe('Business · Schedule H register', () => {
  /** Dev's G4 register: a medical store had no way to see it on the phone. */
  it('lists each Schedule H sale with its doctor, and says so where none was written', async () => {
    server(['batches']);
    await openReports();
    await fireEvent.press(await screen.findByText('Schedule H register'));
    expect(await screen.findByText('Dr. Mehta')).toBeTruthy();
    expect(screen.getByText('Not written')).toBeTruthy();
    expect(screen.getByText('Ramesh Kumar · for Sunita')).toBeTruthy();
    expect(screen.getByText('Quick sale')).toBeTruthy();
    expect(screen.getByText('Azithral 500 (H) × 1 STRIP')).toBeTruthy();
    await waitFor(() => expect(calls.find((c) => c.url === '/reports/schedule-h')?.params).toMatchObject({ date_from: expect.any(String), date_to: expect.any(String) }));
  });

  it('is not offered to a shop that keeps no batches', async () => {
    server([]);
    await openReports();
    expect(await screen.findByText('GST summary')).toBeTruthy();
    expect(screen.queryByText('Schedule H register')).toBeNull();
  });
});
