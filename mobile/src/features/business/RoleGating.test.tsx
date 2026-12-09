import { fireEvent, screen } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../test/fakeApi';
import { renderApp, SESSION } from '../../test/renderApp';

/**
 * The website hides what a role may not do (§19.7.5): a counter clerk sees the
 * customers and the bills but no Remind, Pay, Settle, Add or New bill — not
 * greyed out, absent — and a role without bills is told so instead of an error.
 */
const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'staff', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const MODULES = ['parties', 'sales', 'purchases', 'payments', 'ledger'];
const me = (permissions: string[]) => ({
  ...SESSION,
  tenants: [SHOP],
  active_tenant_id: 't1',
  active_tenant: { features: [], words: {}, enabled_modules: MODULES },
  permissions,
  landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' },
});
const DASH = { tiles: { to_collect: { amount: '2000.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const shop = (c: string, s: string) => ({ customer_balance: c, supplier_balance: s, days_overdue: 2, last_activity_at: null, last_activity_kind: null });
const PARTIES = [
  { id: 'p1', name: 'Mehta Builders', mobile: '+919812345678', is_customer: true, is_supplier: false, balance: '5000.00', status: 'active', tags: [], shop: shop('5000.00', '0.00') },
  { id: 'p2', name: 'Verma Traders', mobile: '+919812345679', is_customer: true, is_supplier: true, balance: '3000.00', status: 'active', tags: [], shop: shop('3000.00', '1000.00') },
];
const META = { page: 1, page_size: 25, total: 2, total_pages: 1, totals: { receivable: '8000.00', payable: '0.00', count: 2 }, has_any: true };
const BILLS_META = { page: 1, page_size: 25, total: 1, total_pages: 1, totals: { count: 1, grand_total: '500.00', amount_due: '0.00' }, has_any: true };
const BILL = { id: 'b1', number: 'INV/1', status: 'paid', party: null, walk_in_name: null, document_date: '2026-12-09', due_on: null, grand_total: '500.00', amount_due: '0.00' };

const server = (permissions: string[]) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(permissions));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/parties') return ok(PARTIES, META);
    if (call.url === '/sales/invoices') return ok([BILL], BILLS_META);
    return apiError(404, 'not_found');
  });

describe('Business · roles', () => {
  it('a clerk who may only read sees customers with no Remind, Settle or Add', async () => {
    server(['parties.party.read', 'sales.invoice.read']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-parties'));
    await screen.findByText('Verma Traders');
    expect(screen.queryByTestId('party-remind')).toBeNull();
    expect(screen.queryByTestId('party-settle')).toBeNull();
    expect(screen.queryByTestId('parties-add')).toBeNull();
  });

  it('the owner’s permissions show every action, as before', async () => {
    server(['parties.party.read', 'parties.party.write', 'ledger.entry.read', 'ledger.reminder.write', 'payments.payment.write', 'sales.invoice.read', 'sales.invoice.write']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-parties'));
    await screen.findByText('Verma Traders');
    expect(screen.getByTestId('party-remind')).toBeTruthy();
    expect(screen.getByTestId('party-settle')).toBeTruthy();
    expect(screen.getByTestId('parties-add')).toBeTruthy();
  });

  it('a clerk who may read bills but not write them has no New bill', async () => {
    server(['sales.invoice.read']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-sales'));
    await screen.findByTestId('sales-totals');
    expect(screen.queryByTestId('sales-new')).toBeNull();
  });

  it('a role without bills is told so, and nothing is asked of the server', async () => {
    server(['parties.party.read']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-sales'));
    expect(await screen.findByTestId('sales-no-access')).toHaveTextContent('Bills are not available', { exact: false });
    expect(calls.some((c) => c.url === '/sales/invoices')).toBe(false);
  });

  it('Home offers a clerk who may only read none of the counter jobs', async () => {
    server(['parties.party.read', 'sales.invoice.read']);
    await renderApp({ signedIn: true });
    await screen.findByTestId('home-quick');
    for (const k of ['bill', 'got', 'item', 'remind']) expect(screen.queryByTestId(`quick-${k}`)).toBeNull();
    expect(screen.queryByTestId('home-collect')).toBeNull();
  });

  it('Home offers each counter job only to a role allowed to do it', async () => {
    server(['sales.invoice.write', 'payments.payment.write']);
    await renderApp({ signedIn: true });
    await screen.findByTestId('home-quick');
    expect(screen.getByTestId('quick-bill')).toBeTruthy();
    expect(screen.getByTestId('quick-got')).toBeTruthy();
    expect(screen.getByTestId('home-collect')).toBeTruthy();
    expect(screen.queryByTestId('quick-item')).toBeNull();
    expect(screen.queryByTestId('quick-remind')).toBeNull();
  });

  it('More lists only the parts the role may read, as the website’s menu does — no Move stock without stock.adjust', async () => {
    server(['parties.party.read', 'sales.invoice.read', 'inventory.stock.read']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    expect(await screen.findByTestId('more-stock-summary')).toBeTruthy();
    expect(screen.getByTestId('more-suppliers')).toBeTruthy();
    for (const id of ['move-stock', 'purchases', 'expenses', 'reports', 'payments', 'price-lists']) expect(screen.queryByTestId(`more-${id}`)).toBeNull();
  });

  it('a role that may move stock sees Move stock', async () => {
    server(['inventory.stock.read', 'inventory.stock.adjust']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    expect(await screen.findByTestId('more-move-stock')).toBeTruthy();
  });
});
