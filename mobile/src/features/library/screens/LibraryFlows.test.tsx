import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';

const ME = { ...SESSION, tenants: [{ id: 't3', membership_id: 'm3', name: 'Vidya Library', role: 'owner', is_default: true, status: 'active', tenant_status: 'active', onboarding_step: 5, primary_app: 'library' }], active_tenant_id: 't3', active_tenant: { features: [], words: {} }, landing: { kind: 'app', tenant_id: 't3', app: 'library', path: '/library' } };
const SHIFT = { id: 's1', name: 'Morning', full_day: false, monthly_fee: '800.00', filled: 1, seats: 40, starts_at: null, ends_at: null };
const STUDENT = { id: 'st1', name: 'Asha', mobile: '9876543210', seat: 14, shift_id: 's1', shift: 'Morning', full_day: false, monthly_fee: '800.00', joined_on: '2026-11-01', paid_to: '2026-12-01', credit: '0.00', status: 'active', hold_until: null, fee: 'over', due: '800.00', days_late: 5, note: '' };
const HOME = { day: '2026-12-06', name: 'Vidya Library', seats: 40, seats_filled: 1, shifts: [SHIFT], collected: '4800.00', payments: 6, due_week: '1600.00', due_week_students: 2, overdue: '800.00', overdue_students: 1, today: [STUDENT], students: 1 };
const COUNTS = { all: 1, over: 1, soon: 0, part: 0, paid: 0, hold: 0 };
const server = () =>
  installFakeApi((call) => {
    if (call.url === '/auth/me') return ok(ME);
    if (call.url === '/memberships/apps') return ok([{ tenant_id: 't3', apps: ['library'] }]);
    if (call.url === '/library/home') return ok(HOME);
    if (call.url?.startsWith('/library/seats')) return ok({ shift_id: 's1', seats: [{ number: 14, student: STUDENT }, { number: 15, student: null }], filled: 1, empty: 1, shifts: [SHIFT] });
    if (call.url?.startsWith('/library/students?')) return ok([STUDENT], { total: 1, page: 1, counts: COUNTS, due: '800.00' });
    if (call.url === '/library/students' && call.method === 'POST') return { status: 201, body: { data: { ...STUDENT, id: 'st2', name: (call.data as { name: string }).name } } };
    if (call.url === '/library/students/st1') return ok({ ...STUDENT, paid_this_year: '4000.00', payments_this_year: 5, attendance: ['2026-12-02'], attendance_month: 'December', last_in: '2026-12-02T09:00:00', messages: 2 });
    if (call.url?.startsWith('/library/students/st1/payments?preview')) return ok({ months: 1, paid_to: '2027-01-01', credit: '0.00' });
    if (call.url === '/library/students/st1/payments' && call.method === 'POST') return { status: 201, body: { data: { id: 'p9', amount: '800.00', mode: 'cash', paid_on: '2026-12-06', months: 1, from_date: '2026-12-01', to_date: '2027-01-01', status: 'live', reason: '' }, meta: { student: { ...STUDENT, fee: 'paid', due: '0.00', paid_to: '2027-01-01' }, receipt: 'Received 800' } } };
    if (call.url?.startsWith('/library/students/st1/payments')) return ok([]);
    if (call.url === '/library/students/st1/hold') return ok({ ...STUDENT, status: 'hold', fee: 'hold' });
    return apiError(404, 'not_found');
  });

describe('Library', () => {
  it("Home shows the server's seats, fees and today's students", async () => {
    server();
    await renderApp({ signedIn: true });
    expect((await screen.findByTestId('library-home-filled')).props.children).toBe('1 of 40 seats filled');
    expect(screen.getByTestId('library-home-collected').props.children).toBe('₹4,800');
    expect(screen.getByTestId('library-home-overdue').props.children).toBe('₹800');
    expect(screen.getByText('Seat 14 · Morning · 5 days late')).toBeTruthy();
  });

  it("enrols a student in the shift's free seat at its fee", async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-students'));
    await fireEvent.press(await screen.findByTestId('library-enrol'));
    await fireEvent.changeText(await screen.findByTestId('enrol-name'), 'Ravi');
    await fireEvent.changeText(screen.getByTestId('enrol-mobile'), '9876500000');
    await fireEvent.press(await screen.findByTestId('enrol-seat-15'));
    await fireEvent.press(screen.getByTestId('enrol-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/library/students')?.data).toMatchObject({ name: 'Ravi', mobile: '9876500000', shift_id: 's1', seat: '15', monthly_fee: '800' }));
  });

  /** One month is the default: the server's "paid to" shows before the money is saved. */
  it('collects one month and shows the paid-to date first', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('library-student-row'));
    await fireEvent.press(await screen.findByTestId('student-collect'));
    expect((await screen.findByTestId('fee-amount')).props.value).toBe('800');
    expect(await screen.findByText('Paid to 1 Jan 2027 after this.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fee-share'));
    await fireEvent.press(screen.getByTestId('fee-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/library/students/st1/payments')?.data).toMatchObject({ amount: '800', mode: 'cash' }));
  });

  it('puts a student on hold after asking', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('library-student-row'));
    await fireEvent.press(await screen.findByTestId('student-more'));
    await fireEvent.press(await screen.findByTestId('student-hold'));
    await fireEvent.press(await screen.findByTestId('student-status-confirm'));
    await waitFor(() => expect(calls.some((c) => c.url === '/library/students/st1/hold')).toBe(true));
  });
});
