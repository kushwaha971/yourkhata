import { fireEvent, screen } from '@testing-library/react-native';

import { apiError, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Soni Jewellers', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const PAGE = {
  stock: [{ purity: 'gold_22k', weight_g: '8.200', value: '93619.40' }],
  rows: [{ id: 'g1', taken_on: '2026-12-06', customer: 'Ramesh Patil', bill_id: 'b1', bill_number: 'INV-0001', purity: 'gold_22k', weight_g: '8.200', less_pct: '2.00', value: '93619.40' }],
};
const server = (page: object, features = ['jewellery']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/old-gold') return ok(page);
    return apiError(404, 'not_found');
  });

describe('Business · Old gold', () => {
  it("shows what is held per purity and each piece with its deduction", async () => {
    server(PAGE);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-old-gold'));
    expect((await screen.findByTestId('old-gold-stock')).props.children).toBe('22K 916: 8.200 g');
    expect(screen.getByText('8.200 g · 22K 916')).toBeTruthy();
    expect(screen.getByText('₹93,619.40')).toBeTruthy();
    expect(screen.getByText(/INV-0001 · .* · Ramesh Patil · less 2%/)).toBeTruthy();
  });

  it('says where old gold comes from when there is none', async () => {
    server({ stock: [], rows: [] });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-old-gold'));
    expect(await screen.findByText('Old gold taken in on a bill shows here.')).toBeTruthy();
  });

  it('is not offered without the jewellery feature', async () => {
    server(PAGE, ['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-old-gold')).toBeNull();
  });
});
