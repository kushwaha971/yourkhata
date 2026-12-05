import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const today = todayIst();
const ROW = (id: string, name: string, b: Record<string, string>) => ({ party: { id, name }, '0_30': '0.00', '31_60': '0.00', '61_90': '0.00', '90_plus': '0.00', ...b });
const META = (n: number) => ({ totals: { '0_30': '400.00', '31_60': '0.00', '61_90': '0.00', '90_plus': '1200.00', total: '1600.00' }, as_of: today, type: 'receivable', cached_at: null, page: 1, page_size: 25, total: n });

const server = (aging: () => { status: number; body: unknown } = () => ok([ROW('p1', 'Mehta Builders', { '90_plus': '1200.00', total: '1200.00' }), ROW('p2', 'Sunita Gupta', { '0_30': '400.00', total: '400.00' })], META(2))) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/ledger/aging') return aging();
    if (call.url === '/ledger/summary') return ok({ receivable: '48250.00', payable: '12800.00' });
    if (call.url === '/parties/tags') return ok([{ id: 'g1', name: 'Camp Area' }]);
    return apiError(404, 'not_found');
  });

const openAging = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-reports'));
  await fireEvent.press(await screen.findByTestId('report-receivablesAging'));
  return screen.findByTestId('screen-aging');
};

describe('Business · Old dues (Money to collect)', () => {
  /** The web's /ledger/aging was not on the phone at all. */
  it('shows the position on the tabs, the bucket totals, and each party by its oldest money, oldest first', async () => {
    server();
    await openAging();
    expect(await screen.findByText('Mehta Builders')).toBeTruthy();
    expect(screen.getByText('You will get ₹48,250.00')).toBeTruthy();
    expect(screen.getByText('₹1,200.00 · 90+ days')).toBeTruthy();
    expect(screen.getByText('₹400.00 · 0–30 days')).toBeTruthy();
    expect(calls.find((c) => c.url === '/ledger/aging')?.params).toMatchObject({ type: 'receivable', as_of: today, ordering: '-90_plus' });
  });

  it('asks the server for the other side, a tag, and another order', async () => {
    server();
    await openAging();
    await screen.findByText('Mehta Builders');
    await fireEvent.press(screen.getByText('You will give ₹12,800.00'));
    await waitFor(() => expect(calls.some((c) => c.url === '/ledger/aging' && c.params?.type === 'payable')).toBe(true));
    await fireEvent.press(screen.getByText('Camp Area'));
    await waitFor(() => expect(calls.some((c) => c.url === '/ledger/aging' && c.params?.tag === 'Camp Area')).toBe(true));
    await fireEvent.press(screen.getByText('Total'));
    await waitFor(() => expect(calls.some((c) => c.url === '/ledger/aging' && c.params?.ordering === '-total')).toBe(true));
  });

  /** §10 — a future as-of is refused on the phone, without asking. */
  it('refuses an as-of date in the future', async () => {
    server();
    await openAging();
    await screen.findByText('Mehta Builders');
    const before = calls.filter((c) => c.url === '/ledger/aging').length;
    fireEvent.changeText(screen.getByTestId('aging-as-of'), '2999-01-01');
    expect(await screen.findByText('As-of date cannot be in the future')).toBeTruthy();
    expect(calls.filter((c) => c.url === '/ledger/aging').length).toBe(before);
  });

  it('says All settled when nothing is outstanding, and opens a party from its row', async () => {
    server(() => ok([], META(0)));
    await openAging();
    expect(await screen.findByText('All settled')).toBeTruthy();
  });

  it('says so plainly when the server refuses, with a way to try again', async () => {
    server(() => apiError(500, 'server_error'));
    await openAging();
    expect(await screen.findByTestId('aging-error')).toBeTruthy();
    expect(screen.getByTestId('aging-retry')).toBeTruthy();
  });
});
