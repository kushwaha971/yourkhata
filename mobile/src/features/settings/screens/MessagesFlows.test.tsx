import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Soni Jewellers', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });

const server = (features: string[]) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/tenants/current/settings' && call.method === 'PUT') return ok({ values: (call.data as { values: object }).values, etag: 'e2' });
    if (call.url === '/tenants/current/settings') return ok({ values: { 'ledger.reminder_templates': { en: 'Hi {name}, {amount} is due.', hi: '' } }, etag: 'e1' });
    return apiError(404, 'not_found');
  });

describe('Business · Messages', () => {
  /** The shop's own words are saved for the open language only; the other language keeps its own. */
  it('a jeweller rewords "order ready" and the preview fills the sample customer', async () => {
    server(['jewellery']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-messages'));
    expect(await screen.findByText("Ramesh Patil, your mangalsutra (ORD-0042) is ready at Soni Jewellers. Balance as per today's rate.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('messages-row-order_ready'));
    await fireEvent.changeText(screen.getByTestId('messages-text'), '{name}, your {what} is ready.');
    expect(screen.getByTestId('messages-preview').props.children).toBe('Ramesh Patil, your mangalsutra is ready.');
    await fireEvent.press(screen.getByTestId('messages-save'));
    await waitFor(() => {
      const put = calls.find((c) => c.method === 'PUT' && c.url === '/tenants/current/settings');
      expect((put?.data as { values: Record<string, unknown> }).values['shop.messages']).toEqual({ order_ready: { en: '{name}, your {what} is ready.', hi: '' } });
      expect(put?.headers?.['If-Match']).toBe('e1');
    });
  });

  it('the payment reminder saves to the ledger templates', async () => {
    server(['jewellery']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-messages'));
    await fireEvent.press(await screen.findByTestId('messages-row-payment_reminder'));
    await fireEvent.changeText(screen.getByTestId('messages-text'), 'Please pay {amount}.');
    await fireEvent.press(screen.getByTestId('messages-save'));
    await waitFor(() => expect((calls.find((c) => c.method === 'PUT')?.data as { values: Record<string, unknown> }).values['ledger.reminder_templates']).toEqual({ en: 'Please pay {amount}.', hi: '' }));
  });

  it('is not offered to a shop without jewellery', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-messages')).toBeNull();
  });
});
