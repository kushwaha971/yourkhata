import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (role: string) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Patel Hardware', role, is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const DELETION = { status: 'active', deletion_requested_at: null, scheduled_for: null, cool_off_days: 30, export_fresh: false, latest_export: null, business_name: 'Patel Hardware' };

const server = (role = 'owner') =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(role));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/tenants/current/exports') return ok([{ id: 'x1', status: 'succeeded', requested_at: '2026-12-05T10:00:00Z', finished_at: '2026-12-05T10:01:00Z', expires_at: '2026-12-12T10:00:00Z', size_bytes: 52_000, row_counts: { parties: 3, items: 2 }, download_url: '/media/exports/x1.zip' }]);
    if (call.url === '/tenants/current/export') return { status: 202, body: { data: { id: 'x2', status: 'queued', requested_at: '2026-12-06T10:00:00Z', row_counts: {} } } };
    if (call.url === '/tenants/current/deletion') return ok(DELETION);
    if (call.url === '/tenants/current/delete-code') return ok({ challenge_id: 'dc1', code_length: 6 });
    if (call.url === '/tenants/current/delete-request') return ok({ ...DELETION, status: 'pending_deletion', scheduled_for: '2027-01-05T00:00:00Z' });
    return apiError(404, 'not_found');
  });

describe('Business · Your data', () => {
  it('lists the downloads and starts a new one', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-data'));
    expect(await screen.findByText('5 rows · 51 KB · link works until 12 Dec 2026')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('data-export'));
    await waitFor(() => expect(calls.some((c) => c.url === '/tenants/current/export' && c.method === 'POST')).toBe(true));
  });

  /** Deleting a business takes a code to the owner's mobile AND the exact name typed. */
  it('deletes the business only with the code and the exact name', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-data'));
    await fireEvent.press(await screen.findByTestId('data-delete'));
    await fireEvent.press(screen.getByTestId('data-delete-send-code'));
    await fireEvent.changeText(await screen.findByTestId('data-delete-code'), '123456');
    await fireEvent.changeText(screen.getByTestId('data-delete-name'), 'Patel');
    await fireEvent.press(screen.getByTestId('data-delete-submit'));
    expect(await screen.findByText('Name does not match.')).toBeTruthy();
    expect(calls.some((c) => c.url === '/tenants/current/delete-request')).toBe(false);
    await fireEvent.changeText(screen.getByTestId('data-delete-name'), 'Patel Hardware');
    await fireEvent.press(screen.getByTestId('data-delete-submit'));
    await waitFor(() => expect(calls.find((c) => c.url === '/tenants/current/delete-request')?.data).toEqual({ challenge_id: 'dc1', code: '123456', confirm_name: 'Patel Hardware', reason: '' }));
    expect(await screen.findByTestId('data-pending')).toBeTruthy();
  });

  it('is not offered to staff', async () => {
    server('staff');
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-data')).toBeNull();
  });
});
