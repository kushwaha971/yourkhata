import { screen } from '@testing-library/react-native';

import { apiError, installFakeApi, ok } from '../test/fakeApi';
import { renderApp, SESSION } from '../test/renderApp';
import { BRAND, getBrandHex, setBrandHex } from '.';

/**
 * WLB-01: the business's own colour paints the phone as it paints the website,
 * only when the business chose it (source tenant or partner), and never the
 * hub or the person's own Money Book.
 */
const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const me = (branding: unknown) => ({
  ...SESSION,
  tenants: [SHOP],
  active_tenant_id: 't1',
  active_tenant: { features: [], words: {}, branding },
  landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' },
});
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const server = (branding: unknown) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(branding));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    return apiError(404, 'not_found');
  });

afterEach(() => setBrandHex(null));

describe('Branding · colour', () => {
  it('a business that chose its colour paints the shop in it', async () => {
    server({ primary_hex: '#7B1FA2', sources: { primary_hex: 'tenant' } });
    await renderApp({ signedIn: true });
    await screen.findByTestId('screen-business-home');
    expect(getBrandHex()).toBe('#7b1fa2');
    expect(BRAND.teal).toBe('#7b1fa2');
  });

  it('the product default is not treated as a choice', async () => {
    server({ primary_hex: '#4F46E5', sources: { primary_hex: 'default' } });
    await renderApp({ signedIn: true });
    await screen.findByTestId('screen-business-home');
    expect(BRAND.teal).toBe('#0e7c86');
  });

  it('an older server without sources keeps the teal', async () => {
    server({ primary_hex: '#7B1FA2' });
    await renderApp({ signedIn: true });
    await screen.findByTestId('screen-business-home');
    expect(getBrandHex()).toBeNull();
  });

  it('a bad value is ignored rather than painted', () => {
    setBrandHex('purple');
    expect(BRAND.teal).toBe('#0e7c86');
  });
});
