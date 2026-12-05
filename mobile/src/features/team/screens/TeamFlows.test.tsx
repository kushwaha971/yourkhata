import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const OWNER = { id: 'm1', user_id: 'u1', full_name: 'Akash', mobile: '+919812345678', role: 'owner', role_label_id: 'tenant.role.owner', status: 'active' };
const RAVI = { id: 'm2', user_id: 'u2', full_name: 'Ravi Kumar', mobile: '+919876543210', role: 'staff', role_label_id: 'tenant.role.staff', status: 'active' };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/members' && call.method === 'GET') return ok([OWNER, RAVI], { page: 1, total: 2 });
    if (call.url === '/roles') return ok([{ code: 'owner', label_id: 'tenant.role.owner', assignable: false }, { code: 'staff', label_id: 'tenant.role.staff', assignable: true }, { code: 'accountant', label_id: 'tenant.role.accountant', assignable: true }]);
    if (call.url === '/members' && call.method === 'POST') return { status: 201, body: { data: { member: { ...RAVI, id: 'm3', full_name: 'Sunil' }, mobile: '+919900011122', sign_in: 'otp', password: null } } };
    if (call.url === '/members/m2/block') return ok({ ...RAVI, status: 'blocked' });
    return apiError(404, 'not_found');
  });

const openTeam = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-team'));
};

describe('Business · Team', () => {
  it('lists the team with each role in dev’s words', async () => {
    server();
    await openTeam();
    expect(await screen.findByText('Ravi Kumar')).toBeTruthy();
    expect(screen.getByText('Staff · +91 98765 43210')).toBeTruthy();
    expect(screen.getByTestId('team-count')).toHaveTextContent('2 people');
  });

  /** Dev adds staff by mobile; they sign in with a WhatsApp code — no email, no password. */
  it('adds a member by name, mobile and role, then says how they sign in', async () => {
    server();
    await openTeam();
    await screen.findByText('Ravi Kumar');
    await fireEvent.press(screen.getByTestId('team-add'));
    await fireEvent.press(screen.getByTestId('team-add-submit'));
    expect(calls.some((c) => c.url === '/members' && c.method === 'POST')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('team-name'), 'Sunil');
    await fireEvent.changeText(screen.getByTestId('team-mobile'), '9900011122');
    await fireEvent.press(screen.getByTestId('team-role-accountant'));
    await fireEvent.press(screen.getByTestId('team-add-submit'));
    expect(await screen.findByTestId('team-added')).toHaveTextContent(/sign in with \+91 99000 11122/);
    const post = calls.find((c) => c.url === '/members' && c.method === 'POST');
    expect(post?.data).toEqual({ full_name: 'Sunil', role: 'accountant', mobile: '+919900011122' });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('blocks a member only after confirming', async () => {
    server();
    await openTeam();
    await fireEvent.press(await screen.findByText('Ravi Kumar'));
    await fireEvent.press(await screen.findByTestId('team-block'));
    expect(calls.some((c) => c.url === '/members/m2/block')).toBe(false);
    await fireEvent.press(await screen.findByTestId('team-confirm'));
    await waitFor(() => expect(calls.some((c) => c.url === '/members/m2/block')).toBe(true));
  });
});
