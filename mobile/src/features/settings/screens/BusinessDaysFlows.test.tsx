import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

/**
 * Settings › Business days (owner, 12 Dec 2026: missing on the phone). The
 * same endpoints and rules as the website: 0 is Monday, one day must stay
 * open, a closure needs a reason, and staff only read.
 */
const shop = (role: string) => ({ id: 't1', membership_id: 'm1', name: 'Patel Hardware', role, is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' });
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const FAR = '2099-11-08';

const server = (role = 'owner', closed: number[] = [6]) => {
  const me = { ...SESSION, tenants: [shop(role)], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/calendar/closed-days' && call.method === 'GET')
      return { status: 200, body: { data: [{ id: 'c1', date: FAR, reason: 'Diwali', module: null }], meta: { closed_weekdays: closed, module_weekdays: {}, readers: ['shop'] } } };
    if (call.url === '/calendar/closed-days' && call.method === 'POST') return { status: 201, body: { data: [{ id: 'c2', date: FAR, reason: 'Holi', module: null }], meta: { skipped_existing: 0 } } };
    if (call.url === '/calendar/closed-days/c1' && call.method === 'DELETE') return { status: 204, body: {} };
    if (call.url === '/calendar/weekdays') return ok({ value: [], modules: {} });
    return apiError(404, 'not_found');
  });
};

const open = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-business-days'));
  return screen.findByTestId('days-weekly');
};

describe('Business · Business days', () => {
  it('shows Sunday closed and the coming holiday, and opens Sunday on a tap', async () => {
    server();
    await open();
    expect(screen.getByText('Diwali')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('days-open-6'));
    await waitFor(() => expect(calls.find((c) => c.url === '/calendar/weekdays')?.data).toEqual({ value: [], modules: {} }));
  });

  it('keeps the last open day open, without asking the server', async () => {
    server('owner', [0, 1, 2, 3, 4, 5]);
    await open();
    await fireEvent.press(screen.getByTestId('days-open-6'));
    expect(await screen.findByText('At least one day must stay open.')).toBeTruthy();
    expect(calls.some((c) => c.url === '/calendar/weekdays')).toBe(false);
  });

  it('adds a closure only with a real date and a reason', async () => {
    server();
    await open();
    await fireEvent.press(screen.getByTestId('days-add'));
    await fireEvent.changeText(await screen.findByTestId('days-from'), '31/02/2027');
    await fireEvent.press(screen.getByTestId('days-save'));
    expect(await screen.findByText('Say why the business is closed.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('days-from'), '24/03/2027');
    await fireEvent.changeText(screen.getByTestId('days-reason'), 'Holi');
    await fireEvent.press(screen.getByTestId('days-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST')?.data).toEqual({ from: '2027-03-24', reason: 'Holi' }));
  });

  it('removes a closure', async () => {
    server();
    await open();
    await fireEvent.press(screen.getByText('Diwali'));
    await fireEvent.press(await screen.findByTestId('days-remove'));
    await waitFor(() => expect(calls.some((c) => c.url === '/calendar/closed-days/c1' && c.method === 'DELETE')).toBe(true));
  });

  it('lets staff read the days but not change them', async () => {
    server('accountant');
    await open();
    expect(screen.getByTestId('days-view-only')).toBeTruthy();
    expect(screen.queryByTestId('days-add')).toBeNull();
    await fireEvent.press(screen.getByTestId('days-open-6'));
    expect(calls.some((c) => c.url === '/calendar/weekdays')).toBe(false);
  });
});
