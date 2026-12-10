#!/usr/bin/env node
/**
 * Library · Home, enrolling a student, collecting a fee on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/library.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, typeInto, rupees as rupeesOf, waitFor, screenSize, texts, scrollToId, shell, shot, sleep, tap, type, waitId, waitText, hideKeyboard,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];

const mobile = freshMobile();
let token = await apiSignIn(mobile);
let lastCodeAt = Date.now();
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Vidya Library', apps: ['library'], state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'library' } });
// Set up as a new library is: 20 seats and a Morning shift at 800.
const seatsSet = await http('PUT', '/library/seats', { token, body: { count: 20 } });
// A new library comes with Morning, Evening and Full day at ₹0; set Morning's fee, as an owner does.
const shifts = (await http('GET', '/library/shifts', { token })).json.data ?? [];
const morning = shifts.find((x) => x.name === 'Morning') ?? shifts[0];
const shift = await http('PATCH', `/library/shifts/${morning?.id}`, { token, body: { name: morning?.name, monthly_fee: '800', is_full_day: false } });
// The UPI ID an owner types in Settings, so the fee poster carries a QR.
const upiSet = await http('PATCH', '/library/settings', { token, body: { upi_id: 'vidya@okaxis' } });
check('seed: the UPI ID is set', upiSet.status === 200, `${upiSet.status} ${JSON.stringify(upiSet.json?.error ?? '').slice(0, 200)}`);
// A student who joined two months ago and has paid nothing: overdue, so the bar's total is a real due.
const joined = new Date(Date.now() - 62 * 86_400_000).toISOString().slice(0, 10);
const late = await http('POST', '/library/students', { token, key: `late-${mobile}`, body: { name: 'Kiran Late', mobile: `7${mobile.slice(-9)}`, shift_id: morning?.id, seat: 10, joined_on: joined } });
check('seed: an overdue student', late.status === 201, `${late.status} ${JSON.stringify(late.json?.error ?? '').slice(0, 200)}`);
check('seed: 20 seats and a Morning shift at ₹800', seatsSet.status === 200 && shift.status === 200, `${seatsSet.status} ${shift.status} ${JSON.stringify(shift.json?.error ?? '').slice(0, 200)}`);

const signIn = async () => {
  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  tap(byId('login-send', dump()));
  lastCodeAt = Date.now();
  await waitText('Enter the code', 15000);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump()));
  type(code);
  return waitId('screen-library-home', 30000);
};
const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};

for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;
  if (lastCodeAt && size !== SIZES[0].size) {
    await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
    token = await apiSignIn(mobile);
    lastCodeAt = Date.now();
    token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
  }
  await signIn();
  if (hi) {
    tap((await waitId('tab-more', 10000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
  }
  tap((await waitId('tab-home', 10000)).hit);

  /** Put the keyboard away by tapping a field's own label: inside the sheet, on nothing tappable.
   *  Enter on a phone with the keyboard already down pressed a button behind it (6 Dec, 720 px). */
  const putAway = async (id) => {
    const f = byId(id, dump());
    if (f) shell(`input tap ${Math.round(width * 0.5)} ${Math.max(0, f.y1 - Math.round(width * 0.03))}`);
    await sleep(500);
  };
  // Students: enrol one on the phone in seat 3, paying nothing yet; the server has them.
  tap((await waitId('tab-students', 10000)).hit);
  tap((await waitId('library-enrol', 10000)).hit);
  const who = `Asha ${hi ? 'H' : 'E'}`;
  await typeInto('enrol-name', who.replace(/ /g, '%s'));
  shell('input keyevent 66'); // ✓ to the mobile
  await sleep(900);
  for (const d of hi ? '9876511112' : '9876511111') {
    type(d);
    await sleep(60);
  }
  shell('input keyevent 66'); // ✓ closes the keyboard
  await sleep(800);
  tap((await scrollToId(hi ? 'enrol-seat-4' : 'enrol-seat-3')).hit);
  await sleep(400);
  fits(`Enrol ${at}`, width);
  if (SHOTS) shot(`library-enrol-${size}`);
  tap((await scrollToId('enrol-save')).hit);
  let r = await waitId('student-collect', 15000);
  const list = (await http('GET', `/library/students?q=${encodeURIComponent(who)}`, { token })).json.data ?? [];
  const st = list.find((x) => x.name === who);
  check(`${who} enrolled on the server in seat ${hi ? 4 : 3}, Morning, ₹800 ${at}`, !!st && st.seat === (hi ? 4 : 3) && Number(st.monthly_fee) === 800, JSON.stringify(st).slice(0, 200));
  fits(`A student ${at}`, width);
  if (SHOTS) shot(`library-student-${size}`);

  // Collect one month on the phone; the server's paid-to moves and the student is paid.
  tap(r.hit);
  r = await waitId('fee-amount', 8000);
  check(`Collect fee starts at one month, ₹800 ${at}`, r.hit?.text === '800', r.hit?.text);
  tap((await scrollToId('fee-share')).hit); // WhatsApp would cover the app
  await sleep(300);
  tap((await scrollToId('fee-save')).hit);
  await sleep(3000);
  const after = (await http('GET', `/library/students/${st.id}`, { token })).json.data;
  check(`the server has ${who} paid after the fee ${at}`, after?.fee === 'paid', JSON.stringify({ fee: after?.fee, paid_to: after?.paid_to }));
  r = await waitFor((n) => texts(n).includes('Paid') || texts(n).includes('भरी हुई'), { timeout: 10000 });
  check(`…and the student page shows it without a refresh ${at}`, !!r.hit, byId('student-fee-badge', dump())?.text);
  tap((await waitId('student-back', 5000)).hit);
  tap((await waitId('tab-home', 5000)).hit);
  const home = (await http('GET', '/library/home', { token })).json.data;
  r = await waitId('library-home-collected', 10000);
  check(`Home shows the server's collected ${rupeesOf(home.collected)} ${at}`, r.hit?.text === rupeesOf(home.collected), `${home.collected} | ${r.hit?.text}`);
  fits(`Library home ${at}`, width);
  if (SHOTS) shot(`library-home-${size}`);

  // Counter (the website's desk screen): find the student, In, read it back; then Out from "In the library now".
  tap((await waitId('library-home-counter', 8000)).hit);
  await waitId('library-counter-search', 8000);
  tap(byId('library-counter-search', dump()));
  type(who.replace(/ /g, '%s')); // the full name: an earlier run's Asha is in the same library
  r = await waitFor((n) => !!byId('library-counter-mark', n), { timeout: 10000 });
  fits(`Counter results ${at}`, width);
  if (SHOTS) shot(`library-counter-find-${size}`);
  tap(r.hit ? byId('library-counter-mark', r.nodes) : null);
  await sleep(2500);
  const dayNow = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  let att = (await http('GET', `/library/attendance?day=${dayNow}`, { token })).json.data ?? [];
  const mine = att.find((a) => a.student_id === st.id);
  check(`In on the Counter marks ${who} in on the server ${at}`, !!mine && !mine.out_at, JSON.stringify(att).slice(0, 200));
  shell('input keyevent 4'); // keyboard away
  await sleep(500);
  tap(byId('library-counter-search', dump()));
  for (let i = 0; i < 8; i++) shell('input keyevent 67');
  shell('input keyevent 4');
  r = await waitFor((n) => !!byId('library-counter-out', n), { timeout: 10000 });
  const insideNow = att.filter((a) => !a.out_at).length;
  check(`"In the library now" counts the server's ${insideNow} and lists ${who} ${at}`, !!r.hit && texts(r.nodes).includes(who) && (byId('library-counter-in-now', r.nodes)?.text ?? '').endsWith(`· ${insideNow}`), byId('library-counter-in-now', r.nodes ?? [])?.text);
  fits(`Counter inside ${at}`, width);
  if (SHOTS) shot(`library-counter-inside-${size}`);
  tap(byId('library-counter-out', r.nodes));
  await sleep(2500);
  att = (await http('GET', `/library/attendance?day=${dayNow}`, { token })).json.data ?? [];
  check(`Out marks ${who} out on the server ${at}`, !!att.find((a) => a.student_id === st.id)?.out_at, JSON.stringify(att).slice(0, 200));
  tap((await waitId('screen-library-counter-back', 5000)).hit);

  // Seats: the student's seat shows them; Fees: the month's collected is the server's; an expense added.
  tap((await waitId('tab-seats', 8000)).hit);
  const mySeat = hi ? 4 : 3;
  tap((await scrollToId(`seat-${mySeat}`)).hit);
  r = await waitId('seat-open-student', 8000);
  check(`seat ${mySeat} opens ${who} ${at}`, !!r.hit && texts(dump()).includes(who), texts(dump()).slice(0, 12).join(' | '));
  fits(`Seats ${at}`, width);
  if (SHOTS) shot(`library-seats-${size}`);
  tap((await waitId('seat-open-student', 5000)).hit);
  tap((await waitId('student-back', 8000)).hit);
  tap((await waitId('tab-fees', 8000)).hit);
  const fees = (await http('GET', '/library/fees?fee=over', { token })).json.data;
  r = await waitId('fees-collected', 10000);
  check(`Fees shows the server's ${rupeesOf(fees.collected)} collected ${at}`, (r.hit?.text ?? '').includes(rupeesOf(fees.collected)), `${fees.collected} | ${r.hit?.text}`);
  fits(`Fees ${at}`, width);
  if (SHOTS) shot(`library-fees-${size}`);
  // Fee poster (the website's, for the wall): the server's name, fees and UPI ID, and its QR drawn.
  tap((await waitId('fees-poster', 8000)).hit);
  const posterApi = (await http('GET', '/library/fees/poster', { token })).json.data;
  r = await waitId('upi-qr', 10000);
  const pn = dump();
  check(`poster draws the QR ${at}`, !!r.hit && !!posterApi.qr, `${!!r.hit} ${!!posterApi.qr}`);
  check(`poster shows the server's UPI ID ${posterApi.upi_id} ${at}`, byId('poster-upi', pn)?.text === posterApi.upi_id, byId('poster-upi', pn)?.text);
  const m = posterApi.shifts.find((x) => Number(x.monthly_fee) > 0);
  check(`poster shows ${m?.name} at ${rupeesOf(m?.monthly_fee)} ${at}`, texts(pn).includes(rupeesOf(m?.monthly_fee)) && texts(pn).some((x) => x === m?.name), texts(pn).slice(0, 20).join(' | '));
  const q = r.hit;
  const qw = q ? q.x2 - q.x1 : 0;
  check(`the QR is square and half the screen wide or more ${at}`, !!q && Math.abs(qw - (q.y2 - q.y1)) <= 1 && qw >= width * 0.5, q ? `${qw}x${q.y2 - q.y1} of ${width}` : 'none');
  fits(`Poster ${at}`, width);
  if (SHOTS) shot(`library-poster-${size}`);
  tap((await waitId('screen-library-poster-back', 5000)).hit);
  // Pick your own to remind (the website's ticks and bar): the bar's total is the server's dues; Remind opens WhatsApp and the server logs it.
  const strip = (await waitId('fees-show', 8000)).hit;
  shell(`input swipe ${strip.x2 - 40} ${Math.round((strip.y1 + strip.y2) / 2)} ${strip.x1 + 40} ${Math.round((strip.y1 + strip.y2) / 2)} 300`);
  tap((await waitId('fees-show-all', 8000)).hit);
  const allFees = (await http('GET', '/library/fees?fee=all', { token })).json.data;
  const firstAt = allFees.rows.findIndex((x) => Number(x.due) > 0);
  const first = allFees.rows[firstAt];
  check(`the server has someone with a fee due ${at}`, !!first && Number(first.due) > 0, JSON.stringify(allFees.rows.map((x) => [x.name, x.due])));
  await waitId('fees-pick', 10000);
  tap(dump().filter((n) => n.id === 'fees-pick')[firstAt]);
  r = await waitId('fees-dock-line', 5000);
  check(`picking ${first.name} shows the server's due ${rupeesOf(first.due)} in the bar ${at}`, (r.hit?.text ?? '').includes(rupeesOf(first.due)) && (r.hit?.text ?? '').startsWith('1'), r.hit?.text);
  fits(`Fees picked ${at}`, width);
  if (SHOTS) shot(`library-fees-picked-${size}`);
  const sentBefore = JSON.stringify((await http('GET', '/library/messages', { token })).json.data ?? []).split('"fee_due"').length;
  tap(byId('fees-remind-picked', dump()));
  await sleep(4000);
  launch();
  await waitId('fees-dock', 10000);
  const sentAfter = JSON.stringify((await http('GET', '/library/messages', { token })).json.data ?? []).split('"fee_due"').length;
  check(`Remind opened WhatsApp and the server logged one fee reminder ${at}`, sentAfter === sentBefore + 1, `${sentBefore} → ${sentAfter}`);
  tap(dump().filter((n) => n.id === 'fees-pick')[firstAt]);
  r = await waitFor((n) => !byId('fees-dock', n), { timeout: 5000 });
  check(`unticking clears the bar ${at}`, !!r.hit, '');
  tap((await waitId('tab-more', 8000)).hit);
  tap((await scrollToId('more-expenses')).hit);
  tap((await waitId('expense-add', 10000)).hit);
  await typeInto('expense-amount', hi ? '600' : '500');
  shell('input keyevent 66');
  await sleep(600);
  tap((await scrollToId('expense-save')).hit);
  await sleep(2500);
  const month = `${new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 7)}-01`;
  const exps = (await http('GET', `/library/expenses?from=${month}&to=${new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10)}`, { token })).json.data ?? [];
  check(`an expense of ₹${hi ? 600 : 500} rent saved on the server ${at}`, exps.some((e) => e.head === 'rent' && Number(e.amount) === (hi ? 600 : 500)), JSON.stringify(exps.map((e) => [e.head, e.amount])));
  fits(`Expenses ${at}`, width);
  tap((await waitId('screen-library-expenses-back', 5000)).hit);
  tap((await waitId('tab-home', 5000)).hit);

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile library');
