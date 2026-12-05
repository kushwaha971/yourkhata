import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Sharma Kirana', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const DETAIL = { id: 'p1', name: 'Mehta Builders', mobile: '+919826011223', balance: '0.00', shop_balance: '18000.00', is_customer: true, is_supplier: false };
const STATEMENT = {
  party: { id: 'p1', name: 'Mehta Builders', mobile_masked: null },
  period: { from: '2026-04-01', to: '2026-12-05' },
  opening_balance: '2000.00', closing_balance: '18000.00', totals: { debit: '16000.00', credit: '0.00' }, has_entries_before_opening: false,
  rows: [{ id: 'l2', entry_date: '2026-12-02', entry_type: 'invoice', direction: 'debit', amount: '16000.00', note: 'Invoice INV/26-27/0142', status: 'posted', running_balance: '18000.00', source: { type: 'sales_document', id: 'b142', number: 'INV/26-27/0142' }, reverses_id: null, supersedes_id: null, reason: null }],
};

describe('Business · Party statement', () => {
  /** Dev's Shop statement: its own book, "Out" and "In", and the server's English note in the merchant's words. */
  it('reads the Shop’s book, heads the money Out and In, and words the invoice line', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/parties') return ok([{ id: 'p1', name: 'Mehta Builders', balance: '18000.00', is_customer: true, status: 'active', tags: [] }], { page: 1, total: 1, total_pages: 1, totals: {} });
      if (call.url === '/parties/p1') return ok(DETAIL);
      if (call.url === '/parties/p1/ledger-entries') return ok([], { next_cursor: null, has_more: false });
      if (call.url === '/parties/p1/statement') return ok(STATEMENT, { next_cursor: null, has_more: false });
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-parties'));
    await fireEvent.press(await screen.findByText('Mehta Builders'));
    await fireEvent.press(await screen.findByTestId('party-statement'));
    expect(await screen.findByText('Invoice INV/26-27/0142')).toBeTruthy();
    expect(screen.getByText('Out')).toBeTruthy();
    expect(screen.getByText('In')).toBeTruthy();
    await waitFor(() => expect(calls.find((c) => c.url === '/parties/p1/statement')?.params).toMatchObject({ book: 'shop' }));
  });
});
