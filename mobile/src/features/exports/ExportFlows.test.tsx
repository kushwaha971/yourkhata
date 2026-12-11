import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { NativeModules, Share } from 'react-native';

import { apiError, calls, installFakeApi, ok } from '../../test/fakeApi';
import { renderApp, SESSION } from '../../test/renderApp';

const SHOP = { id: 't1', membership_id: 'm1', name: 'Patel Hardware', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 4, primary_app: 'shop' };
const ME = { ...SESSION, tenants: [SHOP], active_tenant_id: 't1', landing: { kind: 'app', tenant_id: 't1', app: 'shop', path: '/dashboard' } };
const DASH = { tiles: { to_collect: { amount: '0.00' } }, recent_activity: [], low_stock_items: [], first_use: { has_party: true, has_item: true, has_document: true } };
const ROW = { id: '1', kind: 'invoice', number: 'INV/1', status: 'issued', party: { id: 'p1', name: 'Mehta' }, walk_in_name: null, document_date: '2026-12-01', due_on: null, grand_total: '790.00', amount_paid: '0.00', amount_due: '790.00', is_overdue: false };
const META = { page: 1, total: 1, total_pages: 1, totals: { count: 1, grand_total: '790.00', amount_due: '790.00' }, has_any: true };
const CSV = 'Number,Customer,Total\nINV/1,Mehta,790.00\n';

type Reply = { status: number; body: unknown };
const server = (csv: (call: { params?: Record<string, unknown> }) => Reply, me: object = ME) =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(me);
    if (call.url === '/reports/dashboard') return ok(DASH);
    if (call.url === '/memberships/apps') return ok([]);
    if (call.url === '/sales/invoices' && call.params?.format === 'csv') return csv(call);
    if (call.url === '/sales/invoices') return ok([ROW], META);
    if (call.url === '/reports/exports/x1') return ok({ id: 'x1', status: 'ready' });
    if (call.url === '/reports/exports/x1/download') return { status: 200, body: CSV };
    return apiError(404, 'not_found');
  });

const openBills = async () => {
  await renderApp({ signedIn: true });
  await fireEvent.press(await screen.findByTestId('tab-sales'));
  await screen.findByText('INV/1', { exact: false });
};

let share: jest.SpyInstance;
beforeEach(() => {
  share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/**
 * IMP-02 on the phone: Export on a list sends the list's OWN filters with
 * `?format=csv` and an Accept that names the CSV (dev's 406 lesson), and the
 * file goes to the share sheet — the phone has no file system package.
 */
describe('Export a list', () => {
  it('asks for the CSV of what the screen shows and shares it', async () => {
    server(() => ({ status: 200, body: CSV }));
    await openBills();
    const list = calls.find((c) => c.url === '/sales/invoices')!;
    await fireEvent.press(screen.getByTestId('list-export'));
    await waitFor(() => expect(share).toHaveBeenCalledWith({ title: 'yourkhata-export.csv', message: CSV }));
    const asked = calls.find((c) => c.params?.format === 'csv')!;
    expect(asked.params).toMatchObject({ book: 'shop', date_from: list.params?.date_from, date_to: list.params?.date_to, format: 'csv' });
    expect(String(asked.headers.Accept)).toContain('text/csv');
  });

  /** More than 5,000 rows: a 202 and a job; the phone says so, waits, then shares the stored file. */
  /** Android: the export goes out as a real .csv FILE (WhatsApp sends a file Excel opens), not as pasted text. */
  it('shares a .csv file when the phone can', async () => {
    NativeModules.YkMedia = { shareFile: jest.fn().mockResolvedValue(true) };
    try {
      server(() => ({ status: 200, body: CSV }));
      await openBills();
      await fireEvent.press(screen.getByTestId('list-export'));
      await waitFor(() => expect(NativeModules.YkMedia.shareFile).toHaveBeenCalledWith(CSV, 'yourkhata-export.csv', 'text/csv'));
      expect(share).not.toHaveBeenCalled();
    } finally {
      delete NativeModules.YkMedia;
    }
  });

  it('waits for a big export, then shares it', async () => {
    server(() => ({ status: 202, body: JSON.stringify({ data: { export_id: 'x1', row_count: 6200 } }) }));
    await openBills();
    jest.useFakeTimers();
    await fireEvent.press(screen.getByTestId('list-export'));
    expect(await screen.findByText(/Preparing your file of 6,?200 rows/)).toBeTruthy();
    await act(async () => { jest.advanceTimersByTime(3500); });
    jest.useRealTimers();
    await waitFor(() => expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: CSV })));
  });

  /** Hidden, not refused, for a member without the permission (§19.7.5). */
  it('is not there without reports.export', async () => {
    server(() => ({ status: 200, body: CSV }), { ...ME, permissions: ['sales.invoice.read', 'sales.invoice.write'] });
    await openBills();
    expect(screen.queryByTestId('list-export')).toBeNull();
  });

  /** A refusal is read as JSON, so the server's own sentence reaches the snackbar. */
  it('says the server\'s sentence when it refuses', async () => {
    server(() => ({ status: 429, body: JSON.stringify({ error: { code: 'rate_limited', message: 'Too many requests. Please wait a moment.' } }) }));
    await openBills();
    await fireEvent.press(screen.getByTestId('list-export'));
    expect(await screen.findByText('Too many requests. Please wait a moment.')).toBeTruthy();
    expect(share).not.toHaveBeenCalled();
  });
});
