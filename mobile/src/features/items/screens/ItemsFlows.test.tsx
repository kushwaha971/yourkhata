import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const UNIT = { id: 'u1', code: 'BAG', name: 'Bags', allow_decimal: false };
const row = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: 'Ambuja Cement 50 kg', sku: 'ITM-0001', item_type: 'goods', unit: UNIT, selling_price: '395.00', tax_code: 'GST18',
  track_stock: true, on_hand: '40.000', stock_status: 'ok', status: 'active', ...over,
});
const META = { page: 1, page_size: 25, total: 2, total_pages: 1, totals: { items: 2, stock_value: '12000.00' }, counts: { all: 2, in: 1, low: 1, out: 0 } };
const ITEM = {
  ...row('1'), purchase_price: '300.00', avg_cost: '300.00', stock_value: '12000.00', reorder_point: '10.000', hsn_sac: '2523', tax_inclusive_selling: false,
  tax_rate: { code: 'GST18', name: 'GST 18%', rate: '18.00' }, version: 3,
  movements_recent: [{ id: 'm1', movement_date: '2026-12-01', movement_type: 'opening', qty: '40.000', on_hand_after: '40.000', reason: null, source: { type: 'opening', id: null, number: null } }],
};

const server = (over: (call: Parameters<Parameters<typeof installFakeApi>[0]>[0]) => { status: number; body: unknown } | null = () => null) =>
  installFakeApi((call) => {
    const mine = over(call);
    if (mine) return mine;
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/items' && call.method === 'GET') return ok([row('1'), row('2', { name: 'Tata Steel 8mm', stock_status: 'low', on_hand: '3.000' })], META);
    if (call.url === '/items' && call.method === 'POST') return { status: 201, body: { data: { ...ITEM, id: 'n1', name: 'Asian Paints 1 L', sku: 'ITM-0003' } } };
    if (call.url === '/items/1' && call.method === 'GET') return ok(ITEM);
    if (call.url === '/items/n1') return ok({ ...ITEM, id: 'n1', name: 'Asian Paints 1 L' });
    if (call.url === '/items/1' && call.method === 'PATCH') return ok({ ...ITEM, version: 4 });
    if (call.url === '/units') return ok([UNIT, { id: 'u2', code: 'NOS', name: 'Numbers', allow_decimal: false }]);
    if (call.url === '/taxes/rates') return ok([{ code: 'GST18', name: 'GST 18%', rate: '18.00' }]);
    if (call.url === '/stock-adjustments') return { status: 201, body: { data: { id: 'a1', number: 'ADJ-0001' } } };
    return apiError(404, 'not_found');
  });

const openItems = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-items'));
  return screen.findByTestId('screen-items');
};

describe('Business · Items', () => {
  /** The Items tab used to open the website; it now lists items with the web's words and the server's counts. */
  it('lists items with the server’s totals, the stock tabs’ counts and each item’s badge', async () => {
    server();
    await openItems();
    expect(await screen.findByText('₹12,000')).toBeTruthy();
    expect(screen.getByText('Low · 1')).toBeTruthy();
    expect(screen.getByText('Tata Steel 8mm')).toBeTruthy();
    expect(screen.getByText('On hand 40 BAG')).toBeTruthy();
    expect(within(screen.getByTestId('items-list')).getByText('In stock')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('items-tabs-low'));
    await waitFor(() => expect(calls.some((c) => c.url === '/items' && c.params?.stock === 'low')).toBe(true));
  });

  it('opens an item with its price, stock and movements', async () => {
    server();
    await openItems();
    await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
    expect(await screen.findByTestId('item-onhand')).toHaveTextContent('40 BAG');
    expect(screen.getByText('GST 18% · HSN 2523')).toBeTruthy();
    expect(screen.getByText('Opening stock')).toBeTruthy();
    expect(screen.getByText('In 40')).toBeTruthy();
  });

  /** "Set to" is the count the merchant made; the server is sent the difference, as the web does (FR-5). */
  it('adjusts stock by setting the counted quantity, with a reason', async () => {
    server();
    await openItems();
    await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
    await fireEvent.press(await screen.findByTestId('item-adjust'));
    await fireEvent.press(screen.getByTestId('adjust-mode-to'));
    await fireEvent.changeText(screen.getByTestId('adjust-qty'), '37');
    expect(screen.getByTestId('adjust-after')).toHaveTextContent('On hand 40 → After 37 BAG');
    await fireEvent.press(screen.getByTestId('adjust-post'));
    expect(await screen.findByText('Choose a reason.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('adjust-reason'));
    await fireEvent.press(await screen.findByTestId('adjust-reason-damage'));
    await fireEvent.press(screen.getByTestId('adjust-post'));
    await waitFor(() => expect(calls.some((c) => c.url === '/stock-adjustments')).toBe(true));
    const post = calls.find((c) => c.url === '/stock-adjustments');
    expect(post?.data).toMatchObject({ reason: 'damage', lines: [{ item_id: '1', qty: '-3', unit_cost: null }] });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('adds an item with the web’s body, then opens it', async () => {
    server();
    await openItems();
    await screen.findByText('₹12,000');
    await fireEvent.press(screen.getByTestId('items-add'));
    await fireEvent.press(await screen.findByTestId('item-form-save'));
    expect(await screen.findByText('Enter an item name.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('item-form-name'), 'Asian Paints 1 L');
    await fireEvent.changeText(screen.getByTestId('item-form-selling'), '450');
    await fireEvent.press(screen.getByTestId('item-form-tax'));
    await fireEvent.press(await screen.findByTestId('item-form-tax-GST18'));
    await fireEvent.changeText(screen.getByTestId('item-form-opening'), '12');
    await fireEvent.press(screen.getByTestId('item-form-save'));
    expect(await screen.findByTestId('screen-item')).toBeTruthy();
    const post = calls.find((c) => c.url === '/items' && c.method === 'POST');
    expect(post?.data).toMatchObject({ name: 'Asian Paints 1 L', unit_id: 'u2', selling_price: '450', tax_code: 'GST18', track_stock: true, opening_stock: { qty: '12' } });
    expect(post?.headers['Idempotency-Key']).toBeTruthy();
  });

  it('edits an item with the version it was opened at', async () => {
    server();
    await openItems();
    await fireEvent.press(await screen.findByText('Ambuja Cement 50 kg'));
    await fireEvent.press(await screen.findByTestId('item-edit'));
    await fireEvent.changeText(await screen.findByTestId('item-form-selling'), '410');
    await fireEvent.press(screen.getByTestId('item-form-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/items/1' && c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.data).toMatchObject({ selling_price: '410', version: 3 });
  });
});
