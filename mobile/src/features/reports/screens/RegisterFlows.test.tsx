import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { resolveTaxPeriod } from '../api/registerService';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ROWS = [
  { id: 'r1', document_id: 'b1', date: '2026-12-02', number: 'INV/26-27/0142', kind: 'invoice', status: 'issued', party_name: 'Mehta Builders', is_walk_in: false, grand_total: '9322.00', amount_due: '9322.00' },
  { id: 'r2', document_id: 'b2', date: '2026-12-03', number: 'INV/26-27/0143', kind: 'invoice', status: 'paid', party_name: '', is_walk_in: true, grand_total: '590.00', amount_due: '0.00' },
];

describe('Business · Reports · Registers', () => {
  it('lists the sales register with the server’s GST totals, and asks for unpaid bills', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/reports/sales-register') return ok(ROWS, { page: 1, total: 2, totals: { count: 2, taxable_total: '8400.00', tax: '1512.00', grand_total: '9912.00', amount_due: '9322.00' } });
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-reports'));
    await fireEvent.press(screen.getByTestId('report-salesRegister'));
    expect(await screen.findByText('Mehta Builders')).toBeTruthy();
    expect(screen.getByText('Quick sale')).toBeTruthy();
    expect(screen.getByText('₹1,512.00')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('register-status-unpaid'));
    await waitFor(() => expect(calls.some((c) => c.url === '/reports/sales-register' && c.params?.status === 'issued,partially_paid,overdue')).toBe(true));
  });

  /** Dev's GST quarters start in April: on 5 Dec this quarter is Oct–Dec and the last one Jul–Sep. */
  it('resolves the GST quarters of the April year', () => {
    expect(resolveTaxPeriod('thisQuarter', '2026-12-05')).toEqual({ dateFrom: '2026-10-01', dateTo: '2026-12-05' });
    expect(resolveTaxPeriod('lastQuarter', '2026-12-05')).toEqual({ dateFrom: '2026-07-01', dateTo: '2026-09-30' });
    expect(resolveTaxPeriod('lastQuarter', '2027-02-10')).toEqual({ dateFrom: '2026-10-01', dateTo: '2026-12-31' });
    expect(resolveTaxPeriod('thisFy', '2027-02-10')).toEqual({ dateFrom: '2026-04-01', dateTo: '2027-02-10' });
  });
});
