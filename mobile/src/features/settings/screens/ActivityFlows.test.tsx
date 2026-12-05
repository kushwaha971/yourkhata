import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ROW = { id: 'a1', created_at: `${todayIst()}T05:30:00Z`, actor: { id: 'u1', name: 'Akash', role: 'owner' }, actor_type: 'user', action: 'parties.party.updated', entity_type: 'parties_party', entity_label: 'Mehta Builders', before: { credit_limit: '20000.00' }, after: { credit_limit: '25000.00' }, changed_keys: ['credit_limit'], metadata: {} };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/audit-logs') return ok([ROW], { page: 1, total: 1 });
    return apiError(404, 'not_found');
  });

describe('Business · Activity', () => {
  it('lists today’s activity, filters by type, and opens what changed', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-activity'));
    expect(await screen.findByText(/Mehta Builders/)).toBeTruthy();
    expect(calls.find((c) => c.url === '/audit-logs')?.params).toMatchObject({ date_from: todayIst(), date_to: todayIst() });
    await fireEvent.press(screen.getByTestId('activity-group-parties'));
    await waitFor(() => expect(calls.some((c) => c.url === '/audit-logs' && c.params?.group === 'parties')).toBe(true));
    await fireEvent.press(await screen.findByText(/Mehta Builders/));
    expect(await screen.findByText('Before: 20000.00 · After: 25000.00')).toBeTruthy();
  });
});
