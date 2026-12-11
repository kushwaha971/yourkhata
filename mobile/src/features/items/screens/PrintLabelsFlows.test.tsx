import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { NativeModules } from 'react-native';

import { apiError, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { code128Widths } from '../../../utils/code128';
import { labelsPage } from './PrintLabelsScreen';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ITEM = { id: 'i1', name: 'Ambuja Cement', sku: 'AMB-50', barcode: '8901234567890', item_type: 'goods', unit: { code: 'BAG' }, selling_price: '390.00', tax_code: 'GST28', track_stock: true, on_hand: '40', stock_status: 'in' };
const META = { page: 1, total: 1, total_pages: 1, totals: { items: 1, stock_value: '0.00' }, counts: { all: 1, in: 1, low: 0, out: 0 } };

afterEach(() => { delete NativeModules.YkMedia; });

/**
 * Dev's /items/labels (D P2) on the phone: the page the printer gets is the
 * website's label — business, item, Code 128 of the BARCODE (the SKU only when
 * there is none), code · price — one per piece asked for, on the paper chosen.
 */
describe('Print labels', () => {
  it('draws one label per piece, with the barcode in the bars', () => {
    const html = labelsPage('Patel Hardware', [{ id: 'i1', name: 'Ambuja Cement', code: '8901234567890', price: '₹390', count: '3' }], 'roll', true);
    expect(html.match(/class="l"/g)).toHaveLength(3);
    expect(html).toContain('@page{size:50mm 25mm;margin:0}');
    expect(html).toContain('8901234567890 · ₹390');
    const total = code128Widths('8901234567890').reduce((s, w) => s + w, 0);
    expect(html).toContain(`viewBox="0 0 ${total} 30"`);
    const sheet = labelsPage('A & B', [{ id: 'i1', name: '<x>', code: 'AMB-50', price: '₹390', count: '1' }], 'sheet', false);
    expect(sheet).toContain('repeat(5,38.1mm)');
    expect(sheet).toContain('A &amp; B');
    expect(sheet).toContain('&lt;x&gt;');
    expect(sheet).not.toContain('₹390');
  });

  it('finds an item, sets 2 labels, and prints on the roll through Android', async () => {
    NativeModules.YkMedia = { printHtml: jest.fn().mockResolvedValue(true) };
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/items') return ok([ITEM], META);
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-print-labels'));
    expect(await screen.findByTestId('labels-empty')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('labels-search'), 'amb');
    await fireEvent.press(await screen.findByText('Ambuja Cement'));
    await fireEvent.changeText(await screen.findByTestId('labels-count'), '2');
    await fireEvent.press(screen.getByTestId('labels-print'));
    await waitFor(() => expect(NativeModules.YkMedia.printHtml).toHaveBeenCalled());
    const [html, , paper] = NativeModules.YkMedia.printHtml.mock.calls[0];
    expect(paper).toBe('labels50');
    expect(html.match(/class="l"/g)).toHaveLength(2);
    expect(html).toContain('Patel Hardware');
    expect(html).toContain('8901234567890 · ₹390');
  });
});
