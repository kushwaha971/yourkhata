import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { NativeModules } from 'react-native';

import { apiError, calls, installFakeApi, ok } from '../../../test/fakeApi';
import { renderApp, SESSION } from '../../../test/renderApp';
import { todayIst } from '../../../utils/dates';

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
    if (call.url === '/library/students/st1') return ok({ ...STUDENT, ...studentOver, paid_this_year: '4000.00', payments_this_year: 5, attendance: ['2026-12-02'], attendance_month: 'December', last_in: '2026-12-02T09:00:00', messages: 2 });
    if (call.url?.startsWith('/library/students/st1/payments?preview')) return ok({ months: 1, paid_to: '2027-01-01', credit: '0.00' });
    if (call.url === '/library/students/st1/payments' && call.method === 'POST') return { status: 201, body: { data: { id: 'p9', amount: '800.00', mode: 'cash', paid_on: '2026-12-06', months: 1, from_date: '2026-12-01', to_date: '2027-01-01', status: 'live', reason: '' }, meta: { student: { ...STUDENT, fee: 'paid', due: '0.00', paid_to: '2027-01-01' }, receipt: 'Received 800' } } };
    if (call.url?.startsWith('/library/students/st1/payments')) return ok([]);
    if (call.url === '/library/fees/poster') return ok(poster);
    if (call.url?.startsWith('/library/fees')) return ok({ rows: feeRows, counts: COUNTS, collected: '4800.00', to_come: '1600.00', month: '2026-12-01' });
    if (call.url?.startsWith('/library/messages/text')) return ok({ text: 'Asha ji, your fee of ₹800 is due.', mobile: '9876543210' });
    if (call.url === '/library/students/st1/move') return ok({ ...STUDENT, seat: 15 });
    if (call.url?.startsWith('/library/expenses') && call.method === 'GET') return ok([]);
    if (call.url === '/library/expenses' && call.method === 'POST') return { status: 201, body: { data: { id: 'e1', spent_on: '2026-12-06', head: 'rent', amount: '6000.00', note: '', status: 'live', reason: '' } } };
    if (call.url?.startsWith('/library/books') && call.url.includes('code=111222')) return ok([]);
    if (call.url === '/library/books' && call.method === 'POST') return { status: 201, body: { data: { id: 'bk2', ...(call.data as object), out: [], left: 1 } } };
    if (call.url?.startsWith('/library/books') && call.method === 'GET') return ok([{ id: 'bk1', title: 'Lucent GK', author: '', copies: 2, note: '', code: '', out: [], left: 2 }]);
    if (call.url === '/library/books/bk1/give') return ok({});
    if (call.url === '/library/shifts' && call.method === 'GET') return ok([SHIFT]);
    if (call.url === '/library/shifts/s1') return ok({});
    if (call.url === '/library/settings' && call.method === 'GET') return ok({ sign_as: '', name: 'Vidya Library', upi_id: '', due_soon_days: 3, seats: 40, shifts: 1 });
    if (call.url === '/library/settings' && call.method === 'PATCH') return ok({ sign_as: '', name: 'Vidya Library', upi_id: '', due_soon_days: 5, seats: 40, shifts: 1 });
    if (call.url === '/library/students/st1/resume') return ok({ ...STUDENT });
    if (call.url === '/library/students/st1/hold') return ok({ ...STUDENT, status: 'hold', fee: 'hold' });
    if (call.url?.startsWith('/library/attendance') && call.method === 'GET') return ok(attendance);
    if (call.url === '/library/attendance' && call.method === 'POST') {
      const body = call.data as { student_id: string; out: boolean };
      attendance = body.out ? attendance.map((a) => ({ ...a, out_at: '2026-12-06T11:00:00+05:30' })) : [{ id: 'a1', student_id: body.student_id, student: 'Asha', seat: 14, in_at: '2026-12-06T09:05:00+05:30', out_at: null }];
      return { status: 201, body: { data: {} } };
    }
    return apiError(404, 'not_found');
  });
let attendance: Record<string, unknown>[] = [];
let poster: Record<string, unknown> = {};
let feeRows: Record<string, unknown>[] = [];
let studentOver: Record<string, unknown> = {};
beforeEach(() => {
  attendance = [];
  studentOver = {};
  feeRows = [STUDENT];
  poster = { name: 'Vidya Library', upi_id: 'vidya@upi', shifts: [{ name: 'Morning', monthly_fee: '800.00', full_day: false }, { name: 'Evening', monthly_fee: '0.00', full_day: false }], qr: { modules: ['101', '010', '101'] } };
});

describe('Library', () => {
  /**
   * The website's Counter was missing on the phone, and with it any way to mark
   * a student in or out. Found by name, In marks them (one key per student, day
   * and direction), they show under "In the library now", and Out from there
   * marks them out.
   */
  /** A student who left had no way back on the phone: More was hidden for them. The website's Join again brings them back. */
  it('offers Join again to a student who left, and not Hold or Leave', async () => {
    server();
    studentOver = { status: 'left', fee: 'over' };
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByText('Asha'));
    await fireEvent.press(await screen.findByTestId('student-more'));
    expect(await screen.findByText('Join again')).toBeTruthy();
    expect(screen.queryByTestId('student-hold')).toBeNull();
    expect(screen.queryByTestId('student-leave')).toBeNull();
    await fireEvent.press(screen.getByText('Join again'));
    await waitFor(() => expect(calls.some((c) => c.url === '/library/students/st1/resume' && c.method === 'POST')).toBe(true));
  });

  it('Counter finds a student, marks them in, lists them inside, then marks them out', async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('library-home-counter'));
    expect(await screen.findByText('Nobody is marked in yet today.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('library-counter-search'), 'Asha');
    await fireEvent.press(await screen.findByTestId('library-counter-mark'));
    await waitFor(() => expect(calls.find((c) => c.url === '/library/attendance' && c.method === 'POST')?.data).toEqual({ student_id: 'st1', out: false }));
    expect(calls.find((c) => c.url === '/library/attendance' && c.method === 'POST')?.headers?.['Idempotency-Key']).toBe(`st1-${todayIst()}-in`);
    expect(await screen.findByText('Out')).toBeTruthy();
    expect(screen.getByTestId('library-counter-collect')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('library-counter-search'), '');
    expect(await screen.findByText('In the library now · 1')).toBeTruthy();
    expect(screen.getByText(/^Seat 14 · in since 9:05 am$/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('library-counter-out'));
    await waitFor(() => expect(calls.filter((c) => c.url === '/library/attendance' && c.method === 'POST').at(-1)?.data).toEqual({ student_id: 'st1', out: true }));
    expect(await screen.findByText('In the library now · 0')).toBeTruthy();
  });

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

describe('Library · Seats and Fees', () => {
  it("shows the seat map and moves a student to a free seat", async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-seats'));
    await fireEvent.press(await screen.findByTestId('seat-14'));
    expect(await screen.findByTestId('seat-open-student')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('seat-move'));
    await fireEvent.press(await screen.findByTestId('move-seat-15'));
    await fireEvent.press(screen.getByTestId('move-save'));
    await waitFor(() => expect(calls.find((c) => c.url === '/library/students/st1/move')?.data).toEqual({ seat: 15, shift_id: 's1' }));
  });

  /** Nothing is sent by the app: Remind shows the server's words and opens WhatsApp one student at a time. */
  it("Fees shows the month's figures from the server", async () => {
    server();
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-fees'));
    expect((await screen.findByTestId('fees-collected')).props.children).toBe('₹4,800 collected');
    expect(screen.getByTestId('fees-to-come').props.children).toBe('₹1,600 still to come');
  });

  /** Picking your own set to remind was website-only: the phone could remind only every overdue student, in order. */
  it('picks students, shows the count and their dues, and reminds them one at a time on WhatsApp', async () => {
    server();
    feeRows = [STUDENT, { ...STUDENT, id: 'st2', name: 'Ravi', mobile: '9811111111', due: '650.50' }, { ...STUDENT, id: 'st3', name: 'Meena', mobile: '9822222222' }];
    const open = jest.spyOn(require('react-native').Linking, 'openURL').mockResolvedValue(true);
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-fees'));
    const ticks = await screen.findAllByTestId('fees-pick');
    expect(screen.queryByTestId('fees-dock')).toBeNull();
    await fireEvent.press(ticks[0]);
    await fireEvent.press(ticks[1]);
    expect(screen.getByTestId('fees-dock-line').props.children).toBe('2 selected · ₹1,450.50');
    expect(screen.getByTestId('fees-collect-picked').props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(screen.getByTestId('fees-remind-picked'));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0]?.[0]).toBe(`https://wa.me/919876543210?text=${encodeURIComponent('Asha ji, your fee of ₹800 is due.')}`);
    expect(await screen.findByText('Next: Ravi · 1 left')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('fees-remind-next'));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(calls.filter((c) => c.url === '/library/messages' && c.method === 'POST').length).toBe(2));
    expect(screen.getByTestId('fees-dock-line').props.children).toBe('2 selected · ₹1,450.50');
    // Another chip starts with nothing picked.
    await fireEvent.press(screen.getByText(/^Due soon/));
    await waitFor(() => expect(screen.queryByTestId('fees-dock')).toBeNull());
    open.mockRestore();
  });
  /** The website's fee poster with the UPI QR was missing on the phone: the wall had nothing to scan. */
  it("Fees opens the poster: the server's fees and its QR, and Share sends the same words", async () => {
    server();
    const share = jest.spyOn(require('react-native').Share, 'share').mockResolvedValue({ action: 'sharedAction' });
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-fees'));
    await fireEvent.press(await screen.findByTestId('fees-poster'));
    expect((await screen.findByTestId('poster-name')).props.children).toBe('Vidya Library');
    expect(screen.getAllByTestId('poster-shift-fee').map((n) => n.props.children)).toEqual(['₹800', '—']);
    expect(screen.getByTestId('upi-qr')).toBeTruthy();
    expect(screen.getByTestId('poster-upi').props.children).toBe('vidya@upi');
    expect(screen.queryByTestId('poster-no-upi')).toBeNull();
    await fireEvent.press(screen.getByTestId('poster-share'));
    expect(share).toHaveBeenCalledWith({ message: 'Vidya Library\nMonthly fees\nMorning: ₹800\nEvening: —\n\nPay by UPI to vidya@upi' });
    share.mockRestore();
  });

  it('without a UPI ID the poster has no QR and the owner is sent to Settings', async () => {
    server();
    poster = { ...poster, upi_id: '', qr: null };
    await renderApp({ signedIn: true });
    await fireEvent.press(await screen.findByTestId('tab-fees'));
    await fireEvent.press(await screen.findByTestId('fees-poster'));
    expect(await screen.findByText('Add your UPI ID to print a QR on the poster.')).toBeTruthy();
    expect(screen.queryByTestId('upi-qr')).toBeNull();
    await fireEvent.press(screen.getByTestId('poster-add-upi'));
    expect(await screen.findByTestId('screen-library-settings')).toBeTruthy();
  });
});

describe('Library · More', () => {
  const more = async (id: string) => {
    await fireEvent.press(await screen.findByTestId('tab-more'));
    await fireEvent.press(await screen.findByTestId(`more-${id}`));
  };

  it('adds the rent as an expense', async () => {
    server();
    await renderApp({ signedIn: true });
    await more('expenses');
    await fireEvent.press(await screen.findByTestId('expense-add'));
    await fireEvent.changeText(await screen.findByTestId('expense-amount'), '6000');
    await fireEvent.press(screen.getByTestId('expense-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.url === '/library/expenses')?.data).toMatchObject({ head: 'rent', amount: '6000' }));
  });

  it('gives a book to a student', async () => {
    server();
    await renderApp({ signedIn: true });
    await more('books');
    await fireEvent.press(await screen.findByTestId('book-row'));
    await fireEvent.press(await screen.findByTestId('book-give'));
    await fireEvent.press(await screen.findByTestId('book-give-st1'));
    await waitFor(() => expect(calls.find((c) => c.url === '/library/books/bk1/give')?.data).toEqual({ student_id: 'st1' }));
  });

  /**
   * Dev's book scan: a known barcode opens that book (give / take back by one
   * scan), an unknown one opens Add with the barcode filled and saves it.
   */
  it('a scan opens the book, and an unknown barcode adds it', async () => {
    NativeModules.YkMedia = { canScan: jest.fn().mockResolvedValue(true), scan: jest.fn().mockResolvedValueOnce('9789351').mockResolvedValueOnce('111222') };
    try {
      server();
      await renderApp({ signedIn: true });
      await more('books');
      await fireEvent.press(await screen.findByTestId('books-scan'));
      await waitFor(() => expect(calls.some((c) => c.url?.includes('code=9789351'))).toBe(true));
      await fireEvent.press(await screen.findByTestId('book-give'));
      await screen.findByTestId('book-give-st1');
      await fireEvent.press(screen.getByTestId('books-scan'));
      await waitFor(() => expect(screen.getByTestId('book-code').props.value).toBe('111222'));
      await fireEvent.changeText(screen.getByTestId('book-title'), 'Polity');
      await fireEvent.press(screen.getByTestId('book-save'));
      await waitFor(() => expect(calls.find((c) => c.url === '/library/books' && c.method === 'POST')?.data).toMatchObject({ title: 'Polity', code: '111222' }));
    } finally {
      delete NativeModules.YkMedia;
    }
  });

  /** A shift's fee changes only when it was changed: the others are not rewritten. */
  it("saves a shift's new fee and the days before Due soon", async () => {
    server();
    await renderApp({ signedIn: true });
    await more('settings');
    await fireEvent.changeText(await screen.findByTestId('library-fee-s1'), '900');
    await fireEvent.changeText(screen.getByTestId('library-due-soon'), '5');
    await fireEvent.press(screen.getByTestId('library-settings-save'));
    await waitFor(() => expect(calls.find((c) => c.method === 'PATCH' && c.url === '/library/shifts/s1')?.data).toMatchObject({ monthly_fee: '900' }));
    expect(calls.find((c) => c.method === 'PATCH' && c.url === '/library/settings')?.data).toMatchObject({ due_soon_days: 5 });
  });
});
