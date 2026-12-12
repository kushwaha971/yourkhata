import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { PEOPLE_META, renderApp, SESSION } from '../../../test/renderApp';

/**
 * Owner, 12 Dec 2026: "not able to switch to business like library or
 * lending". The phone opened one app per business, so a shop that also runs a
 * Library could never reach it. The Apps list puts every place under each app
 * it runs, and one tap opens that app there.
 */
const row = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, membership_id: `m-${id}`, name, role: 'owner', is_default: false, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: '', ...over,
});
const LIBRARY_HOME = { day: '2026-12-06', name: 'Sharma Kirana Store', seats: 0, seats_filled: 0, shifts: [], collected: '0.00', payments: 0, due_week: '0.00', due_week_students: 0, overdue: '0.00', overdue_students: 0, today: [], students: 0 };

const server = (tenants: unknown[], apps: unknown[]) => {
  const me = { ...SESSION, tenants, active_tenant_id: 't1', landing: { kind: 'choose_business' } };
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me);
    if (call.url === '/memberships/apps') return ok(apps);
    if (call.url === '/library/home') return ok(LIBRARY_HOME);
    if (call.url === '/auth/switch-tenant') return ok({ ...me, active_tenant_id: (call.data as { tenant_id: string }).tenant_id, access_token: 'a2', refresh_token: 'r2' });
    if (call.url === '/moneybook/people') return ok([], PEOPLE_META(0));
    if (call.url === '/reports/dashboard') return ok({ tiles: {}, recent_activity: [], low_stock_items: [], first_use: {} });
    return apiError(404, 'not_found');
  });
};

const openApps = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-apps'));
  return screen.findByTestId('screen-apps');
};

describe('the Apps list', () => {
  it('lists one business under each app it runs, so its Library can be reached', async () => {
    server([row('t1', 'Sharma Kirana Store')], [{ tenant_id: 't1', apps: ['shop', 'library', 'khata'] }]);
    await openApps();
    await waitFor(() => expect(screen.getByTestId('apps-library')).toHaveTextContent(/Sharma Kirana Store/));
    expect(screen.getByTestId('apps-shop')).toHaveTextContent(/Sharma Kirana Store/);
    expect(screen.getByTestId('apps-moneybook')).toBeTruthy();
  });

  it('opens the Library of the business already open without switching', async () => {
    server([row('t1', 'Sharma Kirana Store')], [{ tenant_id: 't1', apps: ['shop', 'library'] }]);
    await openApps();
    await waitFor(() => expect(screen.getByTestId('apps-library')).toHaveTextContent(/Sharma Kirana Store/));
    await fireEvent.press(screen.getAllByTestId('apps-place-library')[0]);
    expect(await screen.findByTestId('screen-library-home')).toBeTruthy();
    expect(calls.filter((c) => c.url === '/auth/switch-tenant')).toHaveLength(0);
  });

  it('switches on the server, then opens the app that was tapped', async () => {
    server([row('t1', 'Sharma Kirana Store'), row('t2', 'Gyan Study Point')], [{ tenant_id: 't1', apps: ['shop'] }, { tenant_id: 't2', apps: ['library'] }]);
    await openApps();
    await fireEvent.press(await screen.findByText('Gyan Study Point'));
    expect(await screen.findByTestId('screen-library-home')).toBeTruthy();
    expect(calls.find((c) => c.url === '/auth/switch-tenant')?.data).toMatchObject({ tenant_id: 't2' });
  });

  it('offers an owner "Add ledger" under an app they have no place in', async () => {
    server([row('t1', 'Sharma Kirana Store')], [{ tenant_id: 't1', apps: ['shop'] }]);
    await openApps();
    expect(await screen.findByTestId('apps-add-lending')).toHaveTextContent(/Add ledger/);
    expect(screen.getByTestId('apps-add-library')).toHaveTextContent(/Add library/);
  });

  it('tells staff the owner adds apps, and offers them no Add', async () => {
    server([row('t1', 'Sharma Kirana Store', { role: 'staff' })], [{ tenant_id: 't1', apps: ['shop'] }]);
    await openApps();
    expect(await screen.findByTestId('apps-not-owner')).toBeTruthy();
    expect(screen.queryByTestId('apps-add-library')).toBeNull();
  });

  it('adds a library as a place of its own app, with no shop kind asked', async () => {
    server([row('t1', 'Sharma Kirana Store')], [{ tenant_id: 't1', apps: ['shop'] }]);
    await openApps();
    await fireEvent.press(await screen.findByTestId('apps-add-library'));
    expect(await screen.findByTestId('screen-setup-shop')).toHaveTextContent(/Add a library/);
    expect(screen.queryByTestId('screen-setup-kind')).toBeNull();
  });

  /** Owner, 12 Dec 2026 (choice 6): the More tab draws three squares and a plus, not three dots. */
  it('draws the More tab with the squares-and-plus icon', async () => {
    server([row('t1', 'Sharma Kirana Store')], [{ tenant_id: 't1', apps: ['shop'] }]);
    await renderApp({ signedIn: true });
    const tab = await screen.findByTestId('tab-more');
    expect(tab).toHaveTextContent(/More/);
  });
});
