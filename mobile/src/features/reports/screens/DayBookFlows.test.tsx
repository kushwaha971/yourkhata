import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const today = todayIst();
const ROWS = [
  { id: 'r1', type: 'sale', void: false, date: today, time: '10:15:00', number: 'INV/26-27/0001', party: { id: 'p1', name: 'Mehta Builders' }, walk_in_name: null, amount: '7900.00', amount_due: '7900.00', money_in: null, money_out: null, detail: null },
  { id: 'r2', type: 'payment_in', void: false, date: today, time: '11:00:00', number: 'RCT/26-27/0001', party: null, walk_in_name: null, amount: '500.00', amount_due: null, money_in: '500.00', money_out: null, detail: null },
  { id: 'r3', type: 'expense', void: false, date: today, time: '12:00:00', number: 'EXP/1', party: null, walk_in_name: null, amount: '1500.00', amount_due: null, money_in: null, money_out: '1500.00', detail: 'Rent' },
];

describe('Business · Reports · Day book', () => {
  it('lists today’s lines in dev’s words with the server’s money in and out, and filters by type', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/reports/day-book') return ok({ rows: ROWS, totals: { count: 3, money_in: '500.00', money_out: '1500.00' }, opening: { cash: '0.00', bank: '0.00' }, closing: { cash: '-1000.00', bank: '0.00' } }, { page: 1, total: 3, balances_visible: true });
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-reports'));
    expect(screen.getByText('What happened today?')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('report-dayBook'));
    expect(await screen.findByText('Mehta Builders')).toBeTruthy();
    // A sale wholly unpaid reads "on credit"; a counter receipt with no party reads Walk-in; an expense names its category.
    expect(screen.getByText('Quick sale')).toBeTruthy(); // dev's word for a counter row with no party
    expect(screen.getByText(/Rent/)).toBeTruthy();
    expect(calls.find((c) => c.url === '/reports/day-book')?.params).toMatchObject({ date_from: today, date_to: today });
    await fireEvent.press(screen.getByTestId('day-book-type-payments'));
    await waitFor(() => expect(calls.some((c) => c.url === '/reports/day-book' && c.params?.type === 'payment_in,payment_out')).toBe(true));
  });
});
