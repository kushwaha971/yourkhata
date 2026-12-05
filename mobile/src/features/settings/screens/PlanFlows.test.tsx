import { fireEvent, screen } from '@testing-library/react-native';

import { apiError, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ME = {
  ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' },
  plan_limits: { plan_code: 'free', limits: { max_users: { limit: 5, used: 4 }, max_parties: { limit: null, used: 120 } } },
};

describe('Business · Plan', () => {
  it('shows each limit the server sends, Unlimited when it has none, and warns near the member limit', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-plan'));
    expect(await screen.findByText('4 of 5 team members used')).toBeTruthy();
    expect(screen.getByText('Nearly full')).toBeTruthy();
    expect(screen.getByText('Unlimited')).toBeTruthy();
    expect(screen.getByTestId('plan-name')).toHaveTextContent('Free');
  });
});
