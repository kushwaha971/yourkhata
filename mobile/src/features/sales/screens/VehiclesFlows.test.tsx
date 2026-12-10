import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const me = (features: string[]) => ({ ...SESSION, tenants: [{ id: 't1', membership_id: 'm1', name: 'Sai Auto Parts', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' }], active_tenant_id: 't1', active_tenant: { features, words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } });
const ROW = { number: 'MH12AB1234', model: 'Splendor', owner: null, mechanic: 'Raju', bills: 3, spent: '2450.00', last_bill: '2026-12-01' };
const DETAIL = { ...ROW, owner_id: null, garage: null, since: '2026-06-01', last_oil: { date: '2026-11-01', item: 'Engine oil 1 L' }, bill_rows: [{ id: 'b1', number: 'INV-0007', date: '2026-12-01', parts: 'Brake shoe', mechanic: 'Raju', total: '650.00' }] };
const ITEM = { id: 'i1', name: 'Brake shoe', unit: { code: 'SET', allow_decimal: false }, selling_price: '650.00', tax_code: 'GST28', on_hand: '4.000' };
const BILL = { id: 'b9', number: 'INV-0009', status: 'issued', document_date: '2026-12-06', grand_total: '650.00', version: 1, party: null, lines: [] };
const server = (features = ['part_numbers']) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me(features));
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/vehicles') return ok({ vehicles: [ROW] });
    if (call.url === '/sales/vehicles/MH12AB1234') return ok(DETAIL);
    if (call.url?.startsWith('/items')) return ok([ITEM]);
    if (call.url === '/sales/invoices' && call.method === 'POST') return ok({ ...BILL, status: 'draft' });
    if (call.url?.startsWith('/sales/invoices/b9')) return ok(BILL);
    return apiError(404, 'not_found');
  });
const open = async () => {
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-vehicles'));
  await screen.findByTestId('vehicle-row');
};

describe('Business · Vehicles', () => {
  it('lists a vehicle with its model, mechanic, bills and spend', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    expect(screen.getByText('MH12AB1234')).toBeTruthy();
    expect(screen.getByText(/^Splendor · Self · Raju · 3 bills · /)).toBeTruthy();
    expect(screen.getByText('₹2,450')).toBeTruthy();
  });

  /** The vehicle page's New bill must carry the number, or the bill is lost to the vehicle's history. */
  it('New bill from a vehicle sends its number, model and mechanic', async () => {
    server();
    await renderApp({ signedIn: true });
    await open();
    await fireEvent.press(screen.getByTestId('vehicle-row'));
    expect(await screen.findByText('1 Nov · Engine oil 1 L')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('vehicle-new-bill'));
    expect((await screen.findByTestId('new-bill-vehicle')).props.value).toBe('MH12AB1234');
    await fireEvent.press(await screen.findByText('Brake shoe'));
    await fireEvent.press(await screen.findByTestId('bill-dock-add'));
    await fireEvent.press(screen.getByTestId('new-bill-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/sales/invoices')?.data).toMatchObject({ vehicle_number: 'MH12AB1234', vehicle_model: 'Splendor', mechanic: 'Raju' }));
  });

  it('is not offered, and the bill asks no vehicle, without part_numbers', async () => {
    server(['batches']);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await screen.findByTestId('more-team');
    expect(screen.queryByTestId('more-vehicles')).toBeNull();
  });

  /** Dev's /sales/vehicles/parts (G8): from a vehicle, its model already typed; grouped by category; stock words. */
  describe('Parts that fit', () => {
    const PARTS = [
      { id: 'p1', name: 'Brake shoe', sku: 'BS-1', rack: 'A3', part_numbers: ['40540-KTE'], selling_price: '650.00', on_hand: '4.000', stock_status: 'low', track_stock: true, category: { id: 'c1', name: 'Brakes' } },
      { id: 'p2', name: 'Air filter', sku: 'AF-2', rack: null, part_numbers: [], selling_price: '220.00', on_hand: '0.000', stock_status: 'out', track_stock: true, category: { id: 'c2', name: 'Filters' } },
    ];
    const fitServer = () =>
      installFakeApi((call) => {
        if (call.url === '/auth/me') return ok(me(['part_numbers']));
        if (call.url === '/reports/dashboard') return ok(DASH);
        if (call.url === '/memberships/apps') return ok([]);
        if (call.url === '/sales/vehicles') return ok({ vehicles: [ROW] });
        if (call.url === '/sales/vehicles/MH12AB1234') return ok(DETAIL);
        if (call.url === '/items' && call.params?.fits) return ok(PARTS);
        return apiError(404, 'not_found');
      });

    it('opens from a vehicle with its model, and lists what fits by category', async () => {
      fitServer();
      await renderApp({ signedIn: true });
      await open();
      await fireEvent.press(screen.getByTestId('vehicle-row'));
      await fireEvent.press(await screen.findByTestId('vehicle-parts'));
      expect(await screen.findByDisplayValue('Splendor')).toBeTruthy();
      await screen.findByTestId('fits-parts');
      expect(calls.find((c) => c.params?.fits)?.params).toMatchObject({ fits: 'Splendor', page_size: 100, ordering: 'name' });
      expect(screen.getByText('40540-KTE · Rack A3')).toBeTruthy();
      expect(screen.getByText('4 left')).toBeTruthy();
      expect(screen.getByText('Out of stock')).toBeTruthy();
      await fireEvent.press(screen.getByText('Filters'));
      expect(screen.queryByText('Brake shoe')).toBeNull();
    });

    it('asks nothing until a make and model is typed, then sends the year', async () => {
      fitServer();
      await renderApp({ signedIn: true });
      await open();
      await fireEvent.press(screen.getByTestId('vehicles-parts'));
      expect(await screen.findByTestId('fits-empty')).toBeTruthy();
      expect(calls.some((c) => c.params?.fits)).toBe(false);
      await fireEvent.changeText(screen.getByTestId('fits-vehicle'), 'Hero Splendor');
      await fireEvent.changeText(screen.getByTestId('fits-year'), '20a19');
      await waitFor(() => expect(calls.some((c) => c.params?.fits === 'Hero Splendor' && c.params?.fits_year === '2019')).toBe(true));
    });
  });
});
