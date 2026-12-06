import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Gupta Mobiles', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const JOB = { id: 'r1', number: 'RJ-0001', party: null, walk_in_name: null, walk_in_mobile: '9876543210', phone_model: 'Redmi Note 12', imei: null, fault: 'Screen cracked', came_with: ['phone'], estimate: '1800.00', ready_by: '2099-01-01', days_late: 0, advance: '0.00', lock_note: null, status: 'open', invoice_id: null };
const server = (features = ['serials']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/repairs' && call.method === 'GET') return ok([JOB], { counts: { open: 1, waiting: 0, ready: 0 } });
    if (call.url === '/sales/repairs' && call.method === 'POST') return ok({ ...JOB, id: 'r2', number: 'RJ-0002' });
    if (call.url === '/sales/repairs/r1/stage') return ok({ ...JOB, status: (call.data as { status: string }).status });
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-repairs'));
  await screen.findByTestId('repair-row');
};

describe('Business · Repairs', () => {
  it('shows the counts and a walk-in job with its fault and estimate', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByText('Open · 1')).toBeTruthy();
    expect(screen.getByText('RJ-0001 · Redmi Note 12')).toBeTruthy();
    expect(screen.getByText(/^Walk-in · 9876543210 · Screen cracked · ready .* · ₹1,800$/)).toBeTruthy();
  });

  it('Ready moves the job on the server', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('repair-row'));
    await fireEvent.press(await screen.findByTestId('repair-ready'));
    await waitFor(() => expect(calls.find((c) => c.url === '/sales/repairs/r1/stage')?.data).toEqual({ status: 'ready' }));
  });

  /** An advance can only sit on a saved customer's account; a walk-in cannot leave one. */
  it('a walk-in job sends the mobile and no advance', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('repair-new'));
    await fireEvent.changeText(await screen.findByTestId('repair-mobile'), '9876543210');
    await fireEvent.changeText(screen.getByTestId('repair-phone'), 'Redmi Note 12');
    await fireEvent.changeText(screen.getByTestId('repair-fault'), 'Screen cracked');
    await fireEvent.changeText(screen.getByTestId('repair-estimate'), '1800');
    await fireEvent.press(screen.getByTestId('repair-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/sales/repairs')?.data).toMatchObject({ party_id: null, walk_in_mobile: '9876543210', phone_model: 'Redmi Note 12', fault: 'Screen cracked', estimate: '1800', advance: '0', came_with: ['phone'] }));
  });

  it('needs the phone and the fault before anything is sent', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('repair-new'));
    await fireEvent.press(await screen.findByTestId('repair-save'));
    expect(calls.some((c) => c.method === 'POST' && c.url === '/sales/repairs')).toBe(false);
  });

  it('is not offered without the serials feature', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-repairs')).toBeNull();
  });
});
