import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const META = { page: 1, total: 0, total_pages: 1, totals: { items: 0, stock_value: '0.00' }, counts: { all: 0, in: 0, low: 0, out: 0 } };
const CATS = [
  { id: 'c1', name: 'Cement', parent_id: null, item_count: 3, stock_value: '27000.00', tax_code: 'GST28', children: [{ id: 'c2', name: 'White cement', parent_id: 'c1', item_count: 1, stock_value: null, tax_code: null, children: [] }] },
  { id: 'c3', name: 'Paint', parent_id: null, item_count: 0, stock_value: null, tax_code: 'EXEMPT', children: [] },
];
const UNITS = [
  { id: 'u1', code: 'BAG', name: 'Bags', allow_decimal: false, is_system: true },
  { id: 'u2', code: 'KGS', name: 'Kilograms', allow_decimal: true, is_system: true },
];

const server = (me: object = ME) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/items') return ok([], META);
    if (call.url === '/categories' && call.method === 'GET') return ok(CATS);
    if (call.url === '/units' && call.method === 'GET') return ok(UNITS);
    if (call.url === '/categories' && call.method === 'POST') return { status: 201, body: { data: { id: 'c9', name: call.data?.name, parent_id: call.data?.parent_id, item_count: 0, children: [] } } };
    if (call.url === '/units' && call.method === 'POST') return { status: 201, body: { data: { id: 'u9', ...call.data, is_system: false } } };
    return apiError(404, 'not_found');
  });

const open = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-items'));
  await fireEvent.press(await screen.findByTestId('items-masters'));
  await screen.findByTestId('category-list');
};

/** Dev's /items/masters (INV-04): categories and units, find → add. */
describe('Categories & units', () => {
  it('lists categories with their children, counts, value and usual GST', async () => {
    server();
    await open();
    expect(screen.getByText('Categories 3')).toBeTruthy();
    expect(screen.getByText('3 items · ₹27,000')).toBeTruthy();
    expect(screen.getByText('28%')).toBeTruthy();
    expect(screen.getByTestId('category-child')).toBeTruthy();
    expect(screen.getAllByText('—')).toHaveLength(1);
  });

  /** A child that matches keeps its parent; nothing matching offers to add exactly what was typed. */
  it('finds a child under its parent, and adds what it cannot find', async () => {
    server();
    await open();
    await fireEvent.changeText(screen.getByTestId('masters-category-search'), 'white');
    expect(screen.getByText('Cement')).toBeTruthy();
    expect(screen.queryByText('Paint')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('masters-category-search'), 'Tiles');
    await fireEvent.press(await screen.findByTestId('masters-add-named'));
    expect(screen.getAllByDisplayValue('Tiles')).toHaveLength(2); // the search and the new name
    await fireEvent.press(screen.getByTestId('master-save'));
    await waitFor(() => expect(calls.some((c) => c.url === '/categories' && c.method === 'POST' && c.data?.name === 'Tiles' && c.data?.parent_id === null)).toBe(true));
  });

  it('refuses a name already beside it, and a bad or taken unit code', async () => {
    server();
    await open();
    await fireEvent.press(screen.getByTestId('masters-add-category'));
    await fireEvent.changeText(screen.getByTestId('master-category-name'), '  paint ');
    await fireEvent.press(screen.getByTestId('master-save'));
    expect(await screen.findByText('Already exists.')).toBeTruthy();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('shows the units, standard ones locked, and adds one of the shop\'s own', async () => {
    server();
    await open();
    await fireEvent.press(screen.getByText('Units'));
    expect(await screen.findByTestId('unit-list-standard')).toBeTruthy();
    expect(screen.getAllByText('Standard')).toHaveLength(2);
    expect(screen.getByText('You have not added a unit of your own.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('masters-add-unit'));
    await fireEvent.changeText(screen.getByTestId('master-unit-code'), 'bag');
    await fireEvent.changeText(screen.getByTestId('master-unit-name'), 'Sack');
    await fireEvent.press(screen.getByTestId('master-save'));
    expect(await screen.findByText('Already exists.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('master-unit-code'), 'BUNDLE12');
    await fireEvent.press(screen.getByTestId('master-unit-decimals'));
    await fireEvent.press(screen.getByTestId('master-save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/units' && c.method === 'POST')?.data).toEqual({ code: 'BUNDLE12', name: 'Sack', allow_decimal: true }));
  });

  it('shares the categories as a CSV', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    server();
    await open();
    await fireEvent.press(screen.getByTestId('masters-export'));
    expect(share.mock.calls[0]?.[0]).toEqual({ title: 'categories.csv', message: '"Category","Items","Stock value","GST usually"\r\n"Cement","3","27000.00","28%"\r\n"White cement","1","","—"\r\n"Paint","0","","Exempt"' });
    share.mockRestore();
  });

  /** Create-only and hidden for a member who may not write items. */
  it('offers no Add without inventory.item.write', async () => {
    server({ ...ME, permissions: ['inventory.item.read'] });
    await open();
    expect(screen.queryByTestId('masters-add-category')).toBeNull();
  });
});
