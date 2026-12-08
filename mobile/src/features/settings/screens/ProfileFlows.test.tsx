import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { NativeModules } from 'react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const TENANT = (masked = false) => ({ name: 'Patel Hardware', legal_name: null, business_type: 'hardware', gst_type: 'regular', gstin: '23AAKFM4421B1Z6', pan: masked ? null : 'AAKFM4421B', state_code: '23', address: { line1: 'Main Road', city: 'Bhopal', pincode: '462001' }, phone: '9812345678', email: null, bank_details: {}, bank_details_masked: masked, upi_vpa: 'patel@upi' });

const BRANDING = { primary_hex: '#0E7C86', app_name: 'Patel Hardware', doc_header: '', doc_footer: '', logo_url: null, signature_url: null, sources: {}, locked_keys: [] };

const server = (masked = false) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/tenants/current' && call.method === 'GET') return ok(TENANT(masked));
    if (call.url === '/tenants/current' && call.method === 'PATCH') return ok(TENANT(masked));
    if (call.url === '/tenants/current/branding') return ok({ ...BRANDING, signature_url: call.method === 'PUT' ? '/media/sig.jpg' : null });
    return apiError(404, 'not_found');
  });

const openProfile = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-profile'));
};

describe('Business · Business details', () => {
  it('saves the profile with dev’s body, clearing the GSTIN when not registered', async () => {
    server();
    await openProfile();
    expect((await screen.findByTestId('profile-name')).props.value).toBe('Patel Hardware');
    expect(screen.getByText('Madhya Pradesh')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('profile-city'), 'Indore');
    await fireEvent.press(screen.getByTestId('profile-gst-unregistered'));
    await fireEvent.press(screen.getByTestId('profile-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/tenants/current' && c.method === 'PATCH')).toBe(true));
    const patch = calls.find((c) => c.url === '/tenants/current' && c.method === 'PATCH');
    expect(patch?.data).toMatchObject({ name: 'Patel Hardware', gst_type: 'unregistered', gstin: null, state_code: '23', address: { line1: 'Main Road', city: 'Indore', pincode: '462001' }, upi_vpa: 'patel@upi', email: null });
  });

  /** A role the server hides bank details from is told so, and they are never sent back blank. */
  it('never sends hidden bank details back', async () => {
    server(true);
    await openProfile();
    expect(await screen.findByTestId('profile-bank-masked')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('profile-save'));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const body = calls.find((c) => c.method === 'PATCH')?.data as Record<string, unknown>;
    expect(body.bank_details).toBeUndefined();
    expect(body.pan).toBeUndefined();
  });

  /** PLT-07 on the phone: the signature is a file part on the branding endpoint, and the profile's unsaved typing survives it. */
  it('uploads a signature from the phone without losing an unsaved edit', async () => {
    NativeModules.YkMedia = { pickPhoto: jest.fn().mockResolvedValue({ uri: 'file:///cache/photos/photo-2.jpg', name: 'photo-2.jpg', type: 'image/jpeg', size: 60_000 }) };
    try {
      server();
      await openProfile();
      await fireEvent.changeText(await screen.findByTestId('profile-city'), 'Indore');
      expect(await screen.findByTestId('profile-signature-none')).toBeTruthy();
      await fireEvent.press(screen.getByTestId('profile-signature-change'));
      await fireEvent.press(await screen.findByTestId('profile-signature-camera'));
      await waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.url === '/tenants/current/branding')).toBe(true));
      const body = calls.find((c) => c.method === 'PUT' && c.url === '/tenants/current/branding')?.data as unknown as FormData;
      expect(Array.from((body as unknown as { keys(): Iterable<string> }).keys())).toEqual(['signature']);
      expect(NativeModules.YkMedia.pickPhoto).toHaveBeenCalledWith('camera');
      expect(await screen.findByTestId('profile-signature')).toBeTruthy();
      expect(screen.getByTestId('profile-city').props.value).toBe('Indore');
    } finally {
      delete NativeModules.YkMedia;
    }
  });
});
