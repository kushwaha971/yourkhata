import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { NativeModules } from 'react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (role: string) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Patel Hardware', role, is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const BRAND = {
  primary_hex: '#0E7C86', secondary_hex: null, app_name: 'Patel Hardware', doc_header: '', doc_footer: '', logo_url: null, signature_url: null,
  legal_footer: '', partner_name: '', sources: { primary_hex: 'default', app_name: 'tenant', doc_header: 'default', doc_footer: 'default', logo_attachment_id: 'default' }, locked_keys: [],
};
/** What a multipart body carried, as key → value. */
const parts = (body: unknown): Record<string, string> => {
  const b = body as { getParts?: () => { fieldName: string; string: string }[]; entries?: () => Iterable<[string, unknown]> } | Record<string, unknown>;
  if (typeof (b as { getParts?: unknown }).getParts === 'function') return Object.fromEntries((b as { getParts: () => { fieldName: string; string: string }[] }).getParts().map((x) => [x.fieldName, x.string]));
  if (typeof (b as { entries?: unknown }).entries === 'function') return Object.fromEntries([...(b as { entries: () => Iterable<[string, unknown]> }).entries()].map(([k, v]) => [k, String(v)]));
  return Object.fromEntries(Object.entries((b ?? {}) as Record<string, unknown>).map(([k, v]) => [k, String(v)]));
};

const server = (role = 'owner') =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(role));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/tenants/current/branding' && call.method === 'PUT') {
      const sent = parts(call.data);
      return ok({ ...BRAND, ...(sent.app_name ? { app_name: sent.app_name } : {}), ...(sent.reset ? { app_name: 'Patel Hardware' } : {}) });
    }
    if (call.url === '/tenants/current/branding') return ok(BRAND);
    if (call.url === '/tenants/current/settings' && call.method === 'PUT') return ok({ values: (call.data as { values: object }).values, etag: 'e2' });
    if (call.url === '/tenants/current/settings') return ok({ values: { 'documents.show_upi_qr': { value: true } }, etag: 'e1' });
    return apiError(404, 'not_found');
  });

const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-branding'));
  await screen.findByTestId('branding-terms');
};

describe('Business · Branding', () => {
  /** Only what changed is sent — an unchanged colour must not overwrite a partner's later default. */
  it('saves only the changed app name', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('branding-more'));
    await fireEvent.changeText(screen.getByTestId('branding-app-name'), 'Patel Tools');
    await fireEvent.press(screen.getByTestId('branding-save'));
    await waitFor(() => expect(parts(calls.find((c) => c.url === '/tenants/current/branding' && c.method === 'PUT')?.data)).toEqual({ app_name: 'Patel Tools' }));
  });

  it('refuses an app name of one letter and sends nothing', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('branding-more'));
    await fireEvent.changeText(screen.getByTestId('branding-app-name'), 'P');
    await fireEvent.press(screen.getByTestId('branding-save'));
    expect(await screen.findByText('Enter an app name of 2–30 characters.')).toBeTruthy();
    expect(calls.some((c) => c.url === '/tenants/current/branding' && c.method === 'PUT')).toBe(false);
  });

  it('saves bill terms and the UPI QR switch through the business settings, with If-Match', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.changeText(screen.getByTestId('branding-terms'), 'Goods once sold are not taken back.');
    await fireEvent.press(screen.getByTestId('branding-terms-save'));
    await waitFor(() => {
      const put = calls.find((c) => c.url === '/tenants/current/settings' && c.method === 'PUT');
      expect((put?.data as { values: Record<string, unknown> }).values['documents.terms']).toEqual({ text: 'Goods once sold are not taken back.' });
      expect(put?.headers?.['If-Match']).toBe('e1');
    });
  });

  it('resets a value the business set back to the default', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('branding-more'));
    await fireEvent.press(screen.getByTestId('branding-reset-app_name'));
    await waitFor(() => expect(parts(calls.find((c) => c.method === 'PUT' && c.url === '/tenants/current/branding')?.data)).toEqual({ reset: 'app_name' }));
  });

  it('is not offered to staff', async () => {
    server('staff');
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-branding')).toBeNull();
  });

  /** ADR-065: the logo saves on its own, as a file part, and a half-typed app name is not thrown away by it. */
  it('uploads a logo from the phone without losing an unsaved edit', async () => {
    NativeModules.YkMedia = { pickPhoto: jest.fn().mockResolvedValue({ uri: 'file:///cache/photos/photo-1.jpg', name: 'photo-1.jpg', type: 'image/jpeg', size: 90_000 }) };
    try {
      server();
      await renderApp({ signedIn: true });
      await open();
      await fireEvent.press(screen.getByTestId('branding-more'));
      await fireEvent.changeText(await screen.findByTestId('branding-app-name'), 'Patel Tools');
      await fireEvent.press(screen.getByTestId('branding-logo-change'));
      await fireEvent.press(await screen.findByTestId('branding-logo-library'));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.url === '/tenants/current/branding')).toBe(true));
      // Jest's FormData is Node's, which stringifies the RN file object; the field set is what matters here.
      expect(Object.keys(parts(calls.find((c) => c.method === 'PUT' && c.url === '/tenants/current/branding')?.data))).toEqual(['logo']);
      expect(NativeModules.YkMedia.pickPhoto).toHaveBeenCalledWith('library');
      expect(screen.getByTestId('branding-app-name').props.value).toBe('Patel Tools');
    } finally {
      delete NativeModules.YkMedia;
    }
  });
});
