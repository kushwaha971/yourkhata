import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const today = todayIst();
const RENT = { id: 'c1', name: 'Rent', status: 'active' };
const exp = (id: string, over: Record<string, unknown> = {}) => ({
  id, number: `EXP-000${id}`, expense_date: today, amount: '1500.00', category: RENT, party: null, mode: 'cash', upi_app: null, reference: '', note: 'Shop rent',
  paid: true, due_on: null, status: 'recorded', void_reason: null, created_by: { id: 'u', name: 'Asha' }, ...over,
});
const META = { page: 1, page_size: 25, total: 2, totals: { amount: '4200.00', count: 2, by_category: [{ category_id: 'c1', name: 'Rent', amount: '1500.00' }] } };

const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/expenses' && call.method === 'GET') return ok([exp('1'), exp('2', { note: 'Tea', amount: '2700.00', paid: false, mode: null, party: { id: 'p1', name: 'Gupta Tea' }, due_on: today })], META);
    if (call.url === '/expenses' && call.method === 'POST') return { status: 201, body: { data: exp('9') } };
    if (call.url === '/expenses/1') return ok(exp('1'));
    if (call.url === '/expenses/1/void') return ok(exp('1', { status: 'void', void_reason: 'Wrong amount' }));
    if (call.url === '/expense-categories' && call.method === 'GET') return ok([RENT]);
    if (call.url === '/expense-categories' && call.method === 'POST') return ok({ id: 'c2', name: 'Hamali', status: 'active' });
    if (call.url === '/parties') return ok([], { page: 1, total: 0, total_pages: 1 });
    return apiError(404, 'not_found');
  });

const openExpenses = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-expenses'));
  return screen.findByTestId('screen-expenses');
};

describe('Business · Expenses', () => {
  it('lists this month’s expenses with the server’s total and top category', async () => {
    server();
    await openExpenses();
    expect(await screen.findByText('₹4,200')).toBeTruthy();
    expect(screen.getByText('Most on: Rent ₹1,500.00')).toBeTruthy();
    expect(screen.getAllByText('Unpaid')).toHaveLength(2); // the tab and the badge
    expect(calls.find((c) => c.url === '/expenses')?.params).toMatchObject({ date_from: `${today.slice(0, 7)}-01`, date_to: today });
    await fireEvent.press(screen.getByTestId('expenses-tab-unpaid'));
    await waitFor(() => expect(calls.some((c) => c.url === '/expenses' && c.params?.paid === 'false')).toBe(true));
  });

  /** The body is the web's toWireBody: a paid expense carries its mode, and the key is reused on a retry. */
  it('adds a paid expense with a category made inline', async () => {
    server();
    await openExpenses();
    await screen.findByText('₹4,200');
    await fireEvent.press(screen.getByTestId('expenses-add'));
    await fireEvent.press(await screen.findByTestId('expense-form-save'));
    expect(await screen.findByText('Enter an amount.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('expense-form-amount'), '350');
    await fireEvent.press(screen.getByTestId('expense-form-category'));
    await fireEvent.changeText(await screen.findByTestId('expense-category-search'), 'Hamali');
    await fireEvent.press(await screen.findByTestId('expense-category-new'));
    await fireEvent.press(screen.getByTestId('expense-form-mode-upi'));
    await fireEvent.changeText(screen.getByTestId('expense-form-reference'), 'UTR123');
    await fireEvent.press(screen.getByTestId('expense-form-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/expenses' && c.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.url === '/expenses' && c.method === 'POST');
    expect(post?.data).toMatchObject({ amount: '350', category_id: 'c2', expense_date: today, paid: true, mode: 'upi', reference: 'UTR123', party_id: null });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
    expect(await screen.findByTestId('screen-expenses')).toBeTruthy();
  });

  it('an unpaid expense needs who it is owed to', async () => {
    server();
    await openExpenses();
    await screen.findByText('₹4,200');
    await fireEvent.press(screen.getByTestId('expenses-add'));
    await fireEvent.changeText(await screen.findByTestId('expense-form-amount'), '200');
    await fireEvent.press(screen.getByTestId('expense-form-paid'));
    await fireEvent.press(screen.getByTestId('expense-form-save'));
    expect(await screen.findByText('Choose who you have to pay')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url === '/expenses')).toBe(false);
  });

  it('voids an expense with a reason, and it stays marked Void', async () => {
    server();
    await openExpenses();
    await fireEvent.press(await screen.findByText('Shop rent'));
    await fireEvent.press(await screen.findByTestId('expense-void'));
    const sheet = await screen.findByTestId('action-sheet');
    await fireEvent.press(within(sheet).getByTestId('expense-void-confirm'));
    expect(await screen.findByText('Give a short reason (3–160 characters)')).toBeTruthy();
    await fireEvent.changeText(within(sheet).getByTestId('expense-void-input'), 'Wrong amount');
    await fireEvent.press(within(sheet).getByTestId('expense-void-confirm'));
    await waitFor(() => expect(calls.find((c) => c.url === '/expenses/1/void')?.data).toEqual({ reason: 'Wrong amount' }));
    expect(await screen.findByTestId('expense-void-reason')).toHaveTextContent('Wrong amount');
  });
});
