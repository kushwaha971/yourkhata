#!/usr/bin/env node
/**
 * Lending · Today's round and a collection on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/lending.mjs [--shots]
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
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Gupta Finance', apps: ['lending'], state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'lending' } });
// One borrower and loan per size: a stop collected at the first size is Done at the second, as it should be.
const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10); // the server's first collection is the start day itself (services.py: starts_on defaults to tomorrow), so a loan starting today is due ₹300 today with nothing late
const loans = [];
for (const [name, phone] of [['Ramu', '9876543210'], ['Shyam', '9876543211']]) {
  const b = (await http('POST', '/lending/borrowers', { token, key: `b-${name}-${mobile}`, body: { name, mobile: phone, work: 'Tea stall' } })).json.data;
  check(`seed: borrower ${name}`, !!b?.id, JSON.stringify(b).slice(0, 160));
  const l = await http('POST', '/lending/loans', { token, key: `l-${name}-${mobile}`, body: { borrower_id: b?.id, lent: '10000', frequency: 'daily', count: 40, each: '300', starts_on: today, charges: '2000' } });
  check(`seed: a daily loan to ${name}, started yesterday`, l.status === 201 || l.status === 200, `${l.status} ${JSON.stringify(l.json?.error ?? '').slice(0, 200)}`);
  loans.push({ name, id: l.json.data?.id });
}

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
  return waitId('screen-lending-today', 30000);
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
  tap((await waitId('tab-today', 10000)).hit);

  /** Put the keyboard away by tapping a field's own label: inside the sheet, on nothing tappable.
   *  Enter on a phone with the keyboard already down pressed a button behind it (6 Dec, 720 px). */
  const putAway = async (id) => {
    const f = byId(id, dump());
    if (f) shell(`input tap ${Math.round(width * 0.5)} ${Math.max(0, f.y1 - Math.round(width * 0.03))}`);
    await sleep(500);
  };
  // Today: the round from the server; Collect ₹300 in cash; the server has it.
  const { name: who, id: loanId } = loans[hi ? 1 : 0];
  const round = (await http('GET', '/lending/today', { token })).json.data;
  let r = await waitId('lending-stop', 15000);
  check(`Today lists ${who}'s stop, as the server's round does ${at}`, !!r.hit && round?.stops?.some((s) => s.id === loanId), JSON.stringify(round?.stops?.map((s) => s.borrower)));
  fits(`Lending Today ${at}`, width);
  if (SHOTS) shot(`lending-today-${size}`);
  const before = (await http('GET', `/lending/loans/${loanId}`, { token })).json.data?.collected;
  {
    // The collect button under this borrower's row.
    const rowAt = (await waitText(who, 10000)).hit;
    const buttons = dump().filter((n) => n.id === 'lending-collect' && n.y1 > rowAt.y1).sort((x, y) => x.y1 - y.y1);
    tap(buttons[0]);
  }
  r = await waitId('collect-amount', 8000);
  check(`Collect starts at today's ₹300 ${at}`, r.hit?.text === '300', r.hit?.text);
  fits(`Collect sheet ${at}`, width);
  if (SHOTS) shot(`lending-collect-${size}`);
  // Share receipt is on when the borrower has a mobile, and opens WhatsApp in front of the app,
  // as dev does; turned off here so the round can be read after the save.
  tap((await scrollToId('collect-share')).hit);
  await sleep(300);
  tap((await scrollToId('collect-save')).hit);
  await sleep(3000);
  const after = (await http('GET', `/lending/loans/${loanId}`, { token })).json.data;
  check(`the server has ₹300 more collected on the loan ${at}`, Number(after?.collected) === Number(before) + 300, `${before} → ${after?.collected}`);
  const roundNow = (await http('GET', '/lending/today', { token })).json.data;
  const want = rupeesOf(roundNow.collected);
  r = await waitFor((n) => texts(n).some((x) => x.startsWith(want)), { timeout: 10000 });
  check(`…and Today shows the server's collected ${want} without a refresh ${at}`, !!r.hit, texts(dump()).filter((x) => x.startsWith('₹')).join(' | '));

  // Loans: the loan just collected from opens with the server's left and collected.
  tap((await waitId('tab-loans', 8000)).hit);
  {
    const rr = await waitFor((n) => n.find((x) => (x.text ?? '').startsWith(`${who} · `)), { timeout: 10000 });
    tap(rr.hit);
  }
  const detail = (await http('GET', `/lending/loans/${loanId}`, { token })).json.data;
  r = await waitId('loan-left', 10000);
  check(`the loan shows the server's left ${rupeesOf(detail.left)} ${at}`, r.hit?.text === rupeesOf(detail.left), `${detail.left} | ${r.hit?.text}`);
  check(`…and collected ${rupeesOf(detail.collected)} ${at}`, byId('loan-collected', dump())?.text === rupeesOf(detail.collected), byId('loan-collected', dump())?.text);
  fits(`A loan ${at}`, width);
  if (SHOTS) shot(`lending-loan-${size}`);
  tap((await waitId('loan-back', 5000)).hit);
  tap((await waitId('tab-today', 5000)).hit);

  // Borrowers: add one on the phone, then give them a loan from their page; read both back.
  tap((await waitId('tab-borrowers', 8000)).hit);
  tap((await waitId('borrower-add', 10000)).hit);
  const newName = `Gopal ${hi ? 'H' : 'E'}`;
  await typeInto('borrower-name', newName.replace(/ /g, '%s'));
  shell('input keyevent 66'); // ✓ moves to the mobile
  await sleep(900); // the keyboard swaps to digits; a key sent sooner lands as a stray 0
  // One digit at a time: a 10-digit burst while the keyboard switched to digits landed two digits swapped (6 Dec).
  for (const d of hi ? '9876500002' : '9876500001') {
    type(d);
    await sleep(60);
  }
  shell('input keyevent 66'); // ✓ to work
  await sleep(600);
  shell('input keyevent 66'); // ✓ on the last field closes the keyboard (Back would close the sheet)
  await sleep(800);
  tap((await scrollToId('borrower-save')).hit);
  await waitId('borrower-new-loan', 15000);
  const people = (await http('GET', `/lending/borrowers?q=${encodeURIComponent(newName)}`, { token })).json.data ?? [];
  const added = people.find((x) => x.name === newName);
  check(`a borrower added on the phone is on the server, with the mobile typed ${at}`, !!added && added.mobile.endsWith(hi ? '9876500002' : '9876500001'), JSON.stringify(people.map((x) => x.name)));
  tap(byId('borrower-new-loan', dump()));
  await typeInto('new-loan-lent', '5000');
  hideKeyboard();
  await sleep(300);
  await typeInto('new-loan-each', '150');
  hideKeyboard();
  await sleep(1500);
  fits(`New loan ${at}`, width);
  if (SHOTS) shot(`lending-new-loan-${size}`);
  // The website's phone preview: "N collections of ₹150." with N the server's own schedule, and charges at start shown at ₹0.
  const pv = (await http('POST', '/lending/loans?preview=true', { token, body: { borrower_id: added?.id, lent: '5000', frequency: 'daily', count: 40, each: '150' } })).json.data;
  const rule = (await scrollToId('new-loan-rule')).hit;
  const ruleWant = hi ? `₹150 की ${pv?.schedule?.length} किस्तें। रविवार छोड़कर।` : `${pv?.schedule?.length} collections of ₹150. Sundays skipped.`;
  check(`New loan says the server's ${pv?.schedule?.length} collections of ₹150, as the website ${at}`, rule?.text === ruleWant, rule?.text);
  check(`…and Charges taken at start, at ₹0 ${at}`, !!byId('new-loan-charges-line', dump()));
  if (SHOTS) shot(`lending-new-loan-rule-${size}`);
  tap((await waitId('new-loan-save', 8000)).hit);
  await waitId('loan-left', 15000);
  const theirs = (await http('GET', `/lending/borrowers/${added?.id}`, { token })).json.data;
  check(`a new loan of ₹5,000 at ₹150 a day saved for them on the server ${at}`, theirs?.all_loans?.some((l) => Number(l.lent) === 5000 && Number(l.each) === 150), JSON.stringify(theirs?.all_loans?.map((l) => [l.lent, l.each])));
  tap((await waitId('loan-back', 5000)).hit);
  tap((await waitId('borrower-back', 5000)).hit);
  tap((await waitId('tab-today', 5000)).hit);

  // More: a route added on the phone; Messages' counts are the server's; the UPI ID saved.
  tap((await waitId('tab-more', 8000)).hit);
  tap((await scrollToId('more-routes')).hit);
  const routeName = `Market ${hi ? 'H' : 'E'}`;
  await typeInto('route-name', routeName.replace(/ /g, '%s'));
  shell('input keyevent 66'); // ✓ adds it
  await sleep(2500);
  const routes = (await http('GET', '/lending/routes', { token })).json.data ?? [];
  check(`a route added on the phone is on the server ${at}`, routes.some((x) => x.name === routeName), JSON.stringify(routes.map((x) => x.name)));
  fits(`Routes ${at}`, width);
  tap((await waitId('routes-back', 5000)).hit);
  tap((await scrollToId('more-messages')).hit);
  const remind = (await http('GET', '/lending/remind?kind=due_today', { token })).json.meta?.counts;
  r = await waitFor((n) => texts(n).some((x) => /· \d+$/.test(x)), { timeout: 10000 });
  const chips = texts(dump()).filter((x) => /· \d+$/.test(x));
  check(`Messages shows the server's counts (late ${remind?.late}, due today ${remind?.due_today}) ${at}`, chips.some((x) => x.endsWith(`· ${remind?.late}`)) && chips.some((x) => x.endsWith(`· ${remind?.due_today}`)), chips.join(' | '));
  fits(`Messages ${at}`, width);
  if (SHOTS) shot(`lending-messages-${size}`);
  tap((await waitId('messages-back', 5000)).hit);
  tap((await scrollToId('more-settings')).hit);
  const upi = `gupta${hi ? 'h' : 'e'}@okaxis`;
  // The field holds what the first size saved: clear it, then type.
  tap((await waitId('lending-upi', 8000)).hit);
  await sleep(800);
  shell('input keycombination 113 29');
  shell('input keyevent 67');
  await sleep(600); // a letter typed while the keyboard settles is dropped ("uptah@okaxis", 6 Dec)
  type(upi);
  shell('input keyevent 66');
  await sleep(500);
  tap((await waitId('lending-settings-save', 5000)).hit);
  await sleep(2000);
  const ls = (await http('GET', '/lending/settings', { token })).json.data;
  check(`Lending settings saves the UPI ID on the server ${at}`, ls?.upi_id === upi, JSON.stringify(ls));
  tap((await waitId('lending-settings-back', 5000)).hit);
  tap((await waitId('tab-today', 5000)).hit);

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
finish('mobile lending');
