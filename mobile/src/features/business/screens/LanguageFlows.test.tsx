import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };

describe('Language', () => {
  /** Only on the phone, the choice lasted until a reload brought the account's English back (emulator, 5 Dec). */
  it('saves the chosen language to the account, as dev’s saveMyProfile does', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me' && call.method === 'PATCH') return ok({});
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-language'));
    await fireEvent.press(await screen.findByTestId('lang-hi'));
    await waitFor(() => expect(calls.find((c) => c.url === '/auth/me' && c.method === 'PATCH')?.data).toEqual({ locale: 'hi' }));
    expect(await screen.findByText('और')).toBeTruthy(); // the More tab, now in Hindi
  });
});
