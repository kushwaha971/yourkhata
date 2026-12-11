import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { NativeModules } from 'react-native';

import { apiError, calls, installFakeApi, ok } from '../../test/fakeApi';
import { renderApp, SESSION } from '../../test/renderApp';

const ME = { ...SESSION, tenants: [{ id: 't3', membership_id: 'm3', name: 'Vidya Library', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: 'library' }], active_tenant_id: 't3', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't3', app: 'library', path: '/library' } };
const HOME = { day: '2026-12-06', name: 'Vidya Library', seats: 40, seats_filled: 0, shifts: [], collected: '0.00', payments: 0, due_week: '0.00', due_week_students: 0, overdue: '0.00', overdue_students: 0, today: [], students: 0 };
const JOB = { id: 'j1', kind: 'students', total_rows: 3, valid_rows: 2, error_rows: 1, duplicates: 0, errors: [{ row: 4, column: 'mobile', message: 'Enter a 10-digit mobile.' }], errors_total: 1, totals: { deposits_held: '1000.00', old_dues: '800.00' }, summary: null, can_commit: true, error: null };

let polls = 0;
let uploadStatus = 'validating';
const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/memberships/apps') return ok([{ tenant_id: 't3', apps: ['library'] }]);
    if (call.url === '/library/home') return ok(HOME);
    if (call.url?.startsWith('/library/students')) return ok([], { total: 0, page: 1, counts: { all: 0 }, due: '0.00' });
    if (call.url === '/imports/templates/students.csv') return { status: 200, body: 'name,mobile,plan\n' };
    if (call.url === '/imports' && call.method === 'POST') return { status: 201, body: { data: { ...JOB, status: uploadStatus, can_commit: false } } };
    if (call.url === '/imports/j1/commit') return { status: 202, body: { data: { ...JOB, status: 'importing', can_commit: false } } };
    if (call.url === '/imports/j1') {
      polls += 1;
      const committed = calls.some((c) => c.url === '/imports/j1/commit');
      return ok(committed ? { ...JOB, status: 'completed', summary: { created_students: 2 } } : { ...JOB, status: 'ready' });
    }
    return apiError(404, 'not_found');
  });

beforeEach(() => {
  polls = 0;
  uploadStatus = 'validating';
  NativeModules.YkMedia = { pickDocument: jest.fn().mockResolvedValue({ uri: 'file:///cache/imports/students.csv', name: 'students.csv', type: 'text/csv', size: 400 }), shareFile: jest.fn().mockResolvedValue(true) };
});
afterEach(() => { delete NativeModules.YkMedia; });

/**
 * Dev's "Import from register" (IMP-01, kind=students) on the phone: the file
 * goes up as `kind` + `file`, the server's check is waited for, its problems
 * are shown by row, and Import sends skip_errors (the good rows go in, the bad
 * stay in the problem file) and duplicates=skip (the same register twice never
 * doubles a student).
 */
describe('Import students', () => {
  it('uploads, shows the problems, imports the good rows, and opens Students', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-students'));
    await fireEvent.press(await screen.findByTestId('students-import'));
    await fireEvent.press(await screen.findByTestId('import-choose'));
    await waitFor(() => expect(calls.find((c) => c.url === '/imports' && c.method === 'POST')).toBeTruthy());
    expect(await screen.findByTestId('import-review', {}, { timeout: 6000 })).toBeTruthy();
    expect(screen.getByText('1 row has problems')).toBeTruthy();
    expect(screen.getByText('Row 4 · mobile: Enter a 10-digit mobile.')).toBeTruthy();
    expect(screen.getByTestId('import-totals')).toHaveTextContent(/₹1,000.*₹800/);
    await fireEvent.press(screen.getByTestId('import-commit'));
    await waitFor(() => expect(calls.find((c) => c.url === '/imports/j1/commit')?.data).toEqual({ skip_errors: true, duplicates: 'skip' }));
    expect(calls.find((c) => c.url === '/imports/j1/commit')?.headers['Idempotency-Key']).toBeTruthy();
    expect(await screen.findByText('2 students imported', {}, { timeout: 6000 })).toBeTruthy();
    await fireEvent.press(screen.getByTestId('import-go'));
    expect(await screen.findByTestId('screen-library-students')).toBeTruthy();
    expect(polls).toBeGreaterThan(0);
  }, 20000);

  /** A small file is checked inside the upload: its reply says ready with can_commit=false, and Import must still appear. */
  it('offers Import when the upload comes back already checked', async () => {
    uploadStatus = 'ready';
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-students'));
    await fireEvent.press(await screen.findByTestId('students-import'));
    await fireEvent.press(await screen.findByTestId('import-choose'));
    expect(await screen.findByTestId('import-commit')).toHaveTextContent('Import 2 good rows, skip 1');
  });

  it('refuses a file that is not a CSV before uploading', async () => {
    NativeModules.YkMedia.pickDocument = jest.fn().mockResolvedValue({ uri: 'file:///x.xlsx', name: 'register.xlsx', type: 'application/vnd.ms-excel', size: 400 });
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-students'));
    await fireEvent.press(await screen.findByTestId('students-import'));
    await fireEvent.press(await screen.findByTestId('import-choose'));
    expect(await screen.findByTestId('import-problem')).toHaveTextContent('Upload a CSV file — you can save an Excel sheet as CSV.');
    expect(calls.some((c) => c.url === '/imports')).toBe(false);
  });

  it('shares the template as a .csv file', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-students'));
    await fireEvent.press(await screen.findByTestId('students-import'));
    await fireEvent.press(await screen.findByTestId('import-template-download'));
    await waitFor(() => expect(NativeModules.YkMedia.shareFile).toHaveBeenCalledWith('name,mobile,plan\n', 'yourkhata-students-template.csv', 'text/csv'));
  });
});
