import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };

const server = () => {
  let features: string[] = [];
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok({ ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features, words: { en: { 'business.kind': 'Hardware shop' } } }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/tenants/current/settings' && call.method === 'GET') return ok({ values: { 'shop.wholesale': { value: false }, 'invoice.prefix': 'INV' }, etag: 'e1' });
    if (call.url === '/tenants/current/settings' && call.method === 'PUT') {
      features = ['orders'];
      return ok({ values: { ...(call.data as { values: object }).values }, etag: 'e2' });
    }
    return apiError(404, 'not_found');
  });
};

describe('Business · Business features', () => {
  /** Wholesale turns orders on with it, the whole object is sent If-Match, and More shows the rows at once. */
  it('turns on wholesale with orders, keeps the other settings, and shows orders on More', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    expect(screen.queryByTestId('more-sales-orders')).toBeNull();
    await fireEvent.press(await screen.findByTestId('more-shop-features'));
    expect(await screen.findByText('Hardware shop')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('shop-features-wholesale'));
    await waitFor(() => expect(calls.some((c) => c.method === 'PUT')).toBe(true));
    const put = calls.find((c) => c.method === 'PUT');
    expect(put?.data).toEqual({ values: { 'shop.wholesale': { value: true }, 'invoice.prefix': 'INV', 'shop.features.orders': { value: true } } });
    expect(put?.headers['If-Match']).toBe('e1');
    await fireEvent.press(screen.getByTestId('shop-features-back'));
    expect(await screen.findByTestId('more-sales-orders')).toBeTruthy();
  });
});
