import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[], role = 'owner') => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Soni Jewellers', role, is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const YESTERDAY = { day: '2026-12-05', rates: { gold_24k: '12710.00', gold_22k: '11650.00', gold_18k: null, silver: '150.00' }, set_by: 'Akash', set_at: '2026-12-05T04:30:00Z' };
const TODAY = (rates: object | null) => ({ day: '2026-12-06', today: rates ? { day: '2026-12-06', rates, set_by: 'Akash', set_at: '2026-12-06T04:30:00Z' } : null, yesterday: YESTERDAY });

const server = (features = ['jewellery', 'rates'], role = 'owner') =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features, role));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/metal-rates/today' && call.method === 'PUT') return ok(TODAY(call.data as object));
    if (call.url === '/metal-rates/today') return ok(TODAY(null));
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-rates'));
  await screen.findByTestId('rate-row-gold_22k');
};

describe("Business · Today's rate", () => {
  it("shows yesterday's figure under each metal and saves only what was typed", async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByTestId('rate-yesterday-gold_22k').props.children).toBe('Yesterday ₹11,650');
    expect(screen.getByText('Not set yet today.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('rate-input-gold_22k'), '11700');
    await fireEvent.press(screen.getByTestId('rate-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.data).toEqual({ gold_24k: null, gold_22k: '11700', gold_18k: null, silver: null }));
  });

  /** A save with nothing typed would wipe the day's rates for every bill. */
  it('refuses to save an empty board', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('rate-save'));
    expect(await screen.findByText('Type at least one rate.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
  });

  it("Same as yesterday copies yesterday's figures", async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('rate-same'));
    expect(screen.getByTestId('rate-input-gold_24k').props.value).toBe('12710');
    expect(screen.getByTestId('rate-input-silver').props.value).toBe('150');
  });

  /** A setter with no name on their account printed "Set at 1:58 pm by ." on the emulator, 6 Dec. */
  it('shows a dash when the person who set the rate has no name', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(me(['jewellery', 'rates']));
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/metal-rates/today') return ok({ ...TODAY({ gold_24k: null, gold_22k: '11650.00', gold_18k: null, silver: null }), today: { day: '2026-12-06', rates: { gold_24k: null, gold_22k: '11650.00', gold_18k: null, silver: null }, set_by: '', set_at: '2026-12-06T08:28:00Z' } });
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByTestId('rate-set-line').props.children).toMatch(/ by —\.$/);
  });

  it('the accountant reads and cannot save', async () => {
    server(['jewellery', 'rates'], 'accountant');
    await renderApp({ signedIn: true });
    await open();
    expect(screen.queryByTestId('rate-save')).toBeNull();
  });

  it('is not offered without the rates feature', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-rates')).toBeNull();
  });
});
