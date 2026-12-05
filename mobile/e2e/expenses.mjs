#!/usr/bin/env node
/**
 * Business · Expenses on a real emulator against the real API. A shop with
 * two expenses this month opens Expenses from More: the total on screen is
 * the server's `meta.totals.amount`; Unpaid is asserted on the NETWORK; a
 * paid UPI expense is added on the phone with a category made inline and
 * read back from the server; then it is voided with a reason and the server
 * must say void. Both sizes, the small one in Hindi, measured.
 *
 *   node e2e/expenses.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog, otpFor, overflow,
  requestsSince, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
  scrollToId,
  hideKeyboard,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const monthFrom = `${today.slice(0, 7)}-01`;

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const cats = (await http('GET', '/expense-categories', { token })).json.data ?? [];
const cat = cats[0];
await http('POST', '/expenses', { token, key: `e1-${mobile}`, body: { amount: '1500.00', category_id: cat.id, expense_date: today, paid: true, mode: 'cash', note: 'Shop rent' } });
await http('POST', '/expenses', { token, key: `e2-${mobile}`, body: { amount: '120.00', category_id: cat.id, expense_date: today, paid: true, mode: 'cash', note: 'Tea' } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const month = async (extra = '') => (await http('GET', `/expenses?date_from=${monthFrom}&date_to=${today}${extra}`, { token })).json;
check('seed: two expenses this month', (await month()).meta?.totals?.count === 2, JSON.stringify((await month()).meta?.totals));

let lastCodeAt = 0;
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
  return waitId('screen-business-home', 30000);
};
const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};

for (const [n, { size, density, hi }] of SIZES.entries()) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width, h: height } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;
  const field = async (id) => {
    // In the left gutter: a swipe that starts on a select presses it (Items run opened the GST sheet, 5 Dec).
    for (let i = 0; i < 8 && !(byId(id, dump())?.y2 < height * 0.8); i += 1) {
      shell(`input swipe ${Math.round(width * 0.02)} ${Math.round(height * 0.7)} ${Math.round(width * 0.02)} ${Math.round(height * 0.45)} 300`);
      await sleep(400);
    }
    return byId(id, dump());
  };
  const settled = async (id) => (await scrollToId(id)).hit;
  const fill = async (id, text) => {
    tap(await settled(id));
    type(text);
    hideKeyboard();
    await sleep(500);
  };

  await signIn();
  tap((await waitId('tab-more', 10000)).hit);
  if (hi) {
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
    // A new language opens the app afresh, on Home.
    tap((await waitId('tab-more', 10000)).hit);
  }
  markLog();
  tap((await scrollToId('more-expenses')).hit);
  let totals = (await month()).meta.totals;
  let r = await waitText(rupees(totals.amount), 15000);
  check(`Expenses opens with the server's month total ${at}`, !!r.hit && !!byId('screen-expenses', r.nodes), texts(r.nodes ?? dump()).join(' | ').slice(0, 300));
  check(`…asked for this month ${at}`, requestsSince().some((q) => q.path.includes('/expenses?') && q.path.includes(`date_from=${monthFrom}`)));
  fits(`Expenses ${at}`, width);
  if (SHOTS) shot(`expenses-${size}`);
  markLog();
  tap(byId('expenses-tab-unpaid', dump()));
  await sleep(1500);
  check(`Unpaid asks the server for paid=false ${at}`, requestsSince().some((q) => q.path.includes('paid=false')));
  tap(byId('expenses-tab-all', dump()));
  await waitText(rupees(totals.amount), 10000);

  // A paid UPI expense, with a category made inline.
  const catName = `Hamali${n + 1}`;
  tap((await waitId('expenses-add', 8000)).hit);
  await waitId('screen-expense-form', 8000);
  await fill('expense-form-amount', '350');
  tap(await settled('expense-form-category'));
  tap((await waitId('expense-category-search', 5000)).hit);
  type(catName);
  tap((await waitId('expense-category-new', 8000)).hit);
  await sleep(800);
  tap(await settled('expense-form-mode-upi'));
  await sleep(300);
  await fill('expense-form-reference', 'UTR123');
  await fill('expense-form-note', `Loading ${n + 1}`);
  fits(`Add expense ${at}`, width);
  if (SHOTS) shot(`expense-form-${size}`);
  tap(byId('expense-form-save', dump()));
  await waitId('screen-expenses', 15000);
  await sleep(1500);
  const after = await month();
  const mine = after.data.find((e) => e.note === `Loading ${n + 1}`);
  check(`the server has the expense: ₹350, UPI, UTR123, ${catName} ${at}`, !!mine && mine.amount === '350.00' && mine.mode === 'upi' && mine.reference === 'UTR123' && mine.category?.name === catName, JSON.stringify(mine && { a: mine.amount, m: mine.mode, r: mine.reference, c: mine.category?.name }));
  check(`…and the month total moved by ₹350 ${at}`, Number(after.meta.totals.amount) - Number(totals.amount) === 350, `${totals.amount} → ${after.meta.totals.amount}`);
  r = await waitText(rupees(after.meta.totals.amount), 10000);
  check(`…and the phone shows the new total ${at}`, !!r.hit);

  // Void it.
  tap((await waitText(`Loading ${n + 1}`, 8000)).hit);
  tap((await waitId('expense-void', 10000)).hit);
  tap((await waitId('expense-void-input', 5000)).hit);
  type('Wrong amount');
  await sleep(600);
  // No Escape here: on a sheet it closes the sheet. The sheet rises above the keyboard instead.

  fits(`Void ${at}`, width);
  if (SHOTS) shot(`expense-void-${size}`);
  // The keyboard's tick, as a merchant with the keyboard up would press it.
  shell('input keyevent 66');
  r = await waitId('expense-void-reason', 15000);
  const voided = (await http('GET', `/expenses/${mine.id}`, { token })).json.data;
  check(`the server marks it void with the reason ${at}`, voided?.status === 'void' && voided?.void_reason === 'Wrong amount', JSON.stringify(voided && { s: voided.status, r: voided.void_reason }));
  check(`…and the phone shows it ${at}`, !!r.hit && !byId('expense-void', dump()));

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('expense-back', 8000)).hit);
    tap((await waitId('expenses-back', 8000)).hit);
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile expenses');
