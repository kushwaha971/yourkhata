import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const SITE = { id: 's1', name: 'Patil Bungalow', party: { id: 'p1', name: 'Joshi Builders', mobile: '9876543210' }, bills: 1, last_bill: '2026-12-01', due: '4500.00', days_late: 5, credit_limit: null };
const server = (features = ['sites']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/sites' && call.method === 'GET') return ok({ sites: [SITE], to_collect: '4500.00', open: 1 });
    if (call.url === '/sales/sites' && call.method === 'POST') return ok({ ...SITE, id: 's2', name: (call.data as { name: string }).name });
    if (call.url === '/sales/sites/s1') return ok({ ...SITE, bill_rows: [{ id: 'b1', number: 'INV-0004', date: '2026-12-01', total: '4500.00', due: '4500.00', status: 'issued' }] });
    if (call.url?.startsWith('/parties')) return ok([{ id: 'p1', name: 'Joshi Builders', mobile: '', balance: '0', last_activity_at: null }]);
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-sites'));
  await screen.findByTestId('site-row');
};

describe('Business · Sites', () => {
  it("shows the server's total to collect, open sites and each site's status", async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByTestId('sites-to-collect').props.children).toBe('₹4,500');
    expect(screen.getByText('Sites 1 open')).toBeTruthy();
    expect(screen.getByText('5 days')).toBeTruthy();
  });

  it('a site opens with its bills, and New bill names the site', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('site-row'));
    expect(await screen.findByText('INV-0004')).toBeTruthy();
    expect(screen.getByText('Site · contractor Joshi Builders')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('site-new-bill'));
    expect(await screen.findByTestId('screen-new-bill')).toBeTruthy();
  });

  /** A site with no contractor or no name would be a place nobody can bill. */
  it('New site needs the contractor and a name before it is sent', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('site-new'));
    await fireEvent.press(await screen.findByTestId('site-save'));
    expect(await screen.findByText('Choose the contractor.')).toBeTruthy();
    expect(screen.getByText("Enter the site's name.")).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url === '/sales/sites')).toBe(false);
  });

  it('is not offered without the sites feature', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-sites')).toBeNull();
  });
});
