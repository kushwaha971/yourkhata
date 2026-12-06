import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Agarwal Traders', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const SCHEME = { id: 's1', code: 'PARLE-OCT', company: 'Parle', rule: 'free', item: { id: 'i1', name: 'Parle-G 1 case', unit: 'case' }, buy_qty: '10.000', free_qty: '1.000', amount: null, min_bill: null, valid_from: '2026-12-01', valid_till: '2099-12-31', active: true, status: 'running', free_given: '18.000', off_given: '0.00', claim: '4820.00' };
const server = (features = ['schemes']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/schemes' && call.method === 'GET') return ok({ schemes: [SCHEME], claims: [{ company: 'Parle', claim: '4820.00' }] });
    if (call.url === '/sales/schemes' && call.method === 'POST') return ok({ ...SCHEME, id: 's2', code: (call.data as { code: string }).code });
    if (call.url === '/sales/schemes/s1') return ok({ ...SCHEME, active: false, status: 'stopped' });
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-schemes'));
  await screen.findByTestId('scheme-row');
};

describe('Business · Schemes', () => {
  it('shows a running scheme with its rule, item and what it has given', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByText('PARLE-OCT · Parle')).toBeTruthy();
    expect(screen.getByText(/^Buy 10, get 1 free · Parle-G 1 case · till .* · 18 case free$/)).toBeTruthy();
  });

  it("Claims shows what to ask each company for", async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('schemes-claims'));
    expect((await screen.findByTestId('scheme-claim')).props.children).toBe('₹4,820');
  });

  it('Stop sends active false', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('scheme-row'));
    await fireEvent.press(await screen.findByTestId('scheme-toggle'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH' && c.url === '/sales/schemes/s1')?.data).toEqual({ active: false }));
  });

  /** A free-goods scheme with no item or no numbers would apply to nothing, or to everything. */
  it('a new scheme needs a name, company, item and numbers before it is sent', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('scheme-new'));
    await fireEvent.press(await screen.findByTestId('scheme-save'));
    expect(await screen.findByText('Enter a name for the scheme.')).toBeTruthy();
    expect(screen.getByText('Choose the item.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST' && c.url === '/sales/schemes')).toBe(false);
  });

  /** Dev parses client_key as a UUID and answered "Missing key." to the phone's short key (emulator, 6 Dec). */
  it('sends a UUID client_key with a new scheme', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('scheme-new'));
    await fireEvent.changeText(await screen.findByTestId('scheme-code'), 'PARLE-OCT');
    await fireEvent.changeText(screen.getByTestId('scheme-company'), 'Parle');
    await fireEvent.press(screen.getByTestId('scheme-rule-percent'));
    await fireEvent.changeText(await screen.findByTestId('scheme-amount'), '2');
    await fireEvent.changeText(screen.getByTestId('scheme-min-bill'), '5000');
    await fireEvent.press(screen.getByTestId('scheme-save'));
    await waitFor(() => expect((calls.find((c) => c.method === 'POST' && c.url === '/sales/schemes')?.data as { client_key: string }).client_key).toMatch(/^[0-9a-f-]{36}$/));
  });

  it('is not offered without the schemes feature', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-schemes')).toBeNull();
  });
});
