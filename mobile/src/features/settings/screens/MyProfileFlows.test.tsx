import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me' && call.method === 'PATCH') return ok({});
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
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
});
