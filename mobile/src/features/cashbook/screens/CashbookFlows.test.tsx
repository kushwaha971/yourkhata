import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const today = todayIst();
const F = (cash: string, bank: string) => ({ cash, bank, total: (Number(cash) + Number(bank)).toFixed(2) });
const BOOK = {
  range: { date_from: `${today.slice(0, 7)}-01`, date_to: today, opening: F('1000.00', '0.00'), in: F('5000.00', '2000.00'), out: F('1500.00', '0.00'), closing: F('4500.00', '2000.00') },
  days: [{
    date: today, opening: F('1000.00', '0.00'), in: F('5000.00', '2000.00'), out: F('1500.00', '0.00'), closing: F('4500.00', '2000.00'), voided_count: 0,
    rows: [
      { id: 'r1', source_type: 'ledger_entry', source_id: 'x', date: today, at: '', direction: 'in', mode: 'cash', upi_app: null, bucket: 'cash', amount: '5000.00', party: { id: 'p', name: 'Mehta Builders' }, category: null, number: 'RCT/1', reference: '', note: '', running_after: F('6000.00', '0.00') },
      { id: 'r2', source_type: 'expense', source_id: 'e', date: today, at: '', direction: 'out', mode: 'cash', upi_app: null, bucket: 'cash', amount: '1500.00', party: null, category: { id: 'c', name: 'Rent', color: 'viz-1' }, number: 'EXP/1', reference: '', note: 'Shop rent', running_after: F('4500.00', '0.00') },
    ],
  }],
  breakdown: { by_category: [{ id: 'c', name: 'Rent', color: 'viz-1', amount: '1500.00' }] },
  buckets: ['cash', 'bank'],
  scope: 'full',
};

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/cashbook') return ok(BOOK);
    return apiError(404, 'not_found');
  });

describe('Business · Cashbook', () => {
  it('shows the server’s opening, in, out and closing, the day’s rows, and where the money went', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-cashbook'));
    expect(await screen.findByTestId('cashbook-records')).toHaveTextContent('Money by your records ₹6,500.00');
    expect(screen.getByText('Received from Mehta Builders')).toBeTruthy();
    // Dev's row label: "Expense: <note>", not "Rent — Shop rent".
    expect(screen.getByText('Expense: Shop rent')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('cashbook-more'));
    expect(screen.getByTestId('cashbook-figures')).toHaveTextContent(/Money in ₹7,000.00/);
    expect(screen.getByText('Rent · ₹1,500.00 · 100%')).toBeTruthy();
    expect(calls.find((c) => c.url === '/cashbook')?.params).toMatchObject({ date_from: `${today.slice(0, 7)}-01`, date_to: today, bucket: 'all' });
  });

  /** The web's close-the-day check: counted cash against the drawer, short by the difference. */
  it('says how short the counted cash is, and Cash asks for the cash bucket', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-cashbook'));
    await fireEvent.changeText(await screen.findByTestId('cashbook-counted'), '4400');
    expect(screen.getByTestId('cashbook-difference')).toHaveTextContent('Short by ₹100');
    expect(screen.getByTestId('cashbook-add-missing')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('cashbook-counted'), '4500');
    expect(screen.getByTestId('cashbook-difference')).toHaveTextContent('Matches');
    await fireEvent.press(screen.getByTestId('cashbook-more'));
    await fireEvent.press(screen.getByTestId('cashbook-bucket-cash'));
    await waitFor(() => expect(calls.some((c) => c.url === '/cashbook' && c.params?.bucket === 'cash')).toBe(true));
  });
});
