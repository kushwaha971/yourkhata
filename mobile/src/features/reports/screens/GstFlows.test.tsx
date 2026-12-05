import { fireEvent, screen } from '@testing-library/react-native';

import { apiError, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const SUMMARY = (gstType: string, net = '972.00') => ({
  outward: { by_rate: { rows: [{ tax_code: 'GST18', tax_rate: '18', is_inter_state: false, taxable_value: '8400.00', cgst: '756.00', sgst: '756.00', igst: '0', cess: '0', invoice_count: 2 }], total: { taxable_value: '8400.00' } } },
  inward: { by_rate: { rows: [], total: { taxable_value: '3000.00' } } },
  gstr3b: { net_payable: { total: net, output_tax: '1512.00', itc: '540.00' } },
  exceptions: [{ document_id: 'b9', document_kind: 'invoice', number: 'INV/26-27/0009', party_name: 'Mehta Builders', issue_code: 'gstin', message: 'GSTIN is missing for a B2B invoice' }],
});

const open = async (gstType: string, net?: string, refuse = false) => {
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/reports/gst-summary' && refuse) return apiError(409, 'gst_not_registered');
    if (call.url === '/reports/gst-summary') return ok(SUMMARY(gstType, net), { gst_type: gstType, document_count: 2, exception_count: 1, filing_due_dates: { gstr3b: '2027-01-20' } });
    return apiError(404, 'not_found');
  });
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-more'));
  await fireEvent.press(await screen.findByTestId('more-reports'));
  await fireEvent.press(screen.getByTestId('report-gstSummary'));
};

describe('Business · Reports · GST summary', () => {
  it('shows the server’s net GST with the GSTR-3B due date, output and ITC, and the issues to fix', async () => {
    await open('regular');
    expect(await screen.findByText('Net GST to pay')).toBeTruthy();
    expect(screen.getByText('₹972.00')).toBeTruthy();
    expect(screen.getAllByText('₹1,512.00')).toHaveLength(2); // Output GST, and the 18% rate's tax
    expect(screen.getByText('1 issue to fix')).toBeTruthy();
    expect(screen.getByText('GSTIN is missing for a B2B invoice')).toBeTruthy();
  });

  /** A negative net is credit carried forward, not "Net GST to pay -₹…". */
  it('calls a negative net the credit carried forward', async () => {
    await open('regular', '-300.00');
    expect(await screen.findByText('Credit carried forward')).toBeTruthy();
    expect(screen.getByText('₹300.00')).toBeTruthy();
  });

  /** The server refuses an unregistered business with 409 gst_not_registered; that is dev's "not registered" state, not "could not load". */
  /** Purchases only: no sales documents, yet the ITC is real and must show (dev's isEmpty needs both). */
  it('shows the credit of a period with purchases and no sales', async () => {
    installFakeApi((call) => {
      if (call.url === '/auth/me') return ok(ME);
      if (call.url === '/reports/dashboard') return ok(DASH);
      if (call.url === '/memberships/apps') return ok([]);
      if (call.url === '/reports/gst-summary')
        return ok(
          { outward: { by_rate: { rows: [], total: { taxable_value: '0.00' } } }, inward: { by_rate: { rows: [{ tax_code: 'GST18', tax_rate: '18', is_inter_state: false, taxable_value: '3000.00', cgst: '270.00', sgst: '270.00', igst: '0', cess: '0', bill_count: 1 }], total: { taxable_value: '3000.00' } } }, gstr3b: { net_payable: { total: '-540.00', output_tax: '0.00', itc: '540.00' } }, exceptions: [] },
          { gst_type: 'regular', document_count: 0, exception_count: 0, filing_due_dates: { gstr3b: '2027-01-20' } }
        );
      return apiError(404, 'not_found');
    });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId('more-reports'));
    await fireEvent.press(screen.getByTestId('report-gstSummary'));
    expect(await screen.findByText('Credit carried forward')).toBeTruthy();
    expect(screen.queryByText('No documents in this period')).toBeNull();
  });

  it('sends a business not registered for GST to its business details', async () => {
    await open('unregistered', undefined, true);
    expect(await screen.findByText('You are not registered for GST')).toBeTruthy();
    expect(screen.getByTestId('gst-open-profile')).toBeTruthy();
  });
});
