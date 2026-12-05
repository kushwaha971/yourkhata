import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };

describe('Business · Reports · Profit', () => {
  it('shows the server’s profit and profit after expenses, a loss as a loss, and switches the view', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/reports/profit')
        return ok(
          [
            { id: 'i1', name: 'Ambuja Cement 50 kg', sale_value: '7900.00', cost: '6000.00', profit: '1900.00', margin_pct: '24.05', uncosted_lines: 0 },
            { id: 'i2', name: 'Sand', sale_value: '500.00', cost: '650.00', profit: '-150.00', margin_pct: '-30.00', uncosted_lines: 0 },
          ],
          { page: 1, total: 2, totals: { sale_value: '8400.00', cost: '6650.00', profit: '1750.00', margin_pct: '20.83', expenses: '2000.00', net_profit: '-250.00', uncosted_lines: 1 }, has_any: true }
        );
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-reports'));
    await fireEvent.press(screen.getByTestId('report-profit'));
    expect(await screen.findByText('Ambuja Cement 50 kg')).toBeTruthy();
    expect(screen.getByText('₹1,750.00')).toBeTruthy();
    // A negative after-expenses figure is a loss in words, never "Profit -₹250".
    expect(screen.getByText('Loss after expenses')).toBeTruthy();
    expect(screen.getByText('₹250.00')).toBeTruthy();
    expect(screen.getByText('1 line has no cost recorded')).toBeTruthy();
    expect(calls.find((c) => c.url === '/reports/profit')?.params).toMatchObject({ group: 'item', ordering: '-profit' });
    await fireEvent.press(screen.getByTestId('profit-by-party'));
    await waitFor(() => expect(calls.some((c) => c.url === '/reports/profit' && c.params?.group === 'party')).toBe(true));
  });
});
