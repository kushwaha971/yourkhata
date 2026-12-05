#!/usr/bin/env node
/**
 * Business · Cashbook on a real emulator against the real API. A shop sells
 * a walk-in bill for cash and pays a ₹1,500 rent expense today; the cashbook
 * opened from More must show the SERVER's money in, money out and closing,
 * the day's rows, and Close the day must call a short drawer short by exactly
 * the difference from the server's closing cash. Both sizes, small in Hindi.
 *
 *   node e2e/cashbook.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog, otpFor, overflow,
  requestsSince, reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
  scrollToId, hideKeyboard,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
const inr = (v) => `${Number(v) < 0 ? '-' : ''}₹${Math.abs(Number(v)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const cement = (await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Ambuja Cement 50 kg', unit_id: bag.id, selling_price: '395.00', purchase_price: '1.00', tax_code: 'GST18', opening_stock: { qty: '100', unit_cost: '1.00', as_of: weekAgo } } })).json.data;
// Drafted first so the SERVER prices it, then issued paid with exactly its total, as the phone does.
const draft = (await http('POST', '/sales/invoices', { token, key: `d-${mobile}`, body: { document_date: today, lines: [{ item_id: cement.id, qty: '10' }] } })).json.data;
const bill = await http('POST', `/sales/invoices/${draft.id}/issue`, { token, key: `s-${mobile}`, body: { version: draft.version, payment: { payment_date: today, mode_breakup: [{ mode: 'cash', amount: draft.grand_total }] } } });
const cat = ((await http('GET', '/expense-categories', { token })).json.data ?? [])[0];
await http('POST', '/expenses', { token, key: `e-${mobile}`, body: { amount: '1500.00', category_id: cat.id, expense_date: today, paid: true, mode: 'cash', note: 'Shop rent' } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const book = async () => (await http('GET', `/cashbook?date_from=${today.slice(0, 7)}-01&date_to=${today}&bucket=all`, { token })).json.data;
let server = await book();
check('seed: a cash bill and a rent expense today', (bill.status === 200 || bill.status === 201) && Number(server?.range?.out?.total) === 1500 && Number(server?.range?.in?.total) > 0, JSON.stringify({ b: bill.status, r: server?.range, e: bill.json?.error }).slice(0, 300));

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

for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width, h: height } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;

  await signIn();
  tap((await waitId('tab-more', 10000)).hit);
  if (hi) {
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
    tap((await waitId('tab-more', 10000)).hit);
  }
  markLog();
  tap((await scrollToId('more-cashbook')).hit);
  server = await book();
  let r = await waitFor((n) => texts(n).some((x) => x.includes(inr(server.range.closing.total))), { timeout: 15000 });
  const all = texts(r.nodes ?? dump());
  check(`Cash book shows money by your records, the server's closing ${at}`, !!r.hit, all.join(' | ').slice(0, 300));
  check(`…asked the server for this month, all buckets ${at}`, requestsSince().some((q) => q.path.includes('/cashbook?') && q.path.includes('bucket=all')));
  fits(`Cashbook ${at}`, width);
  if (SHOTS) shot(`cashbook-${size}`);

  // Close the day: counted ₹100 less than the drawer should hold.
  const expected = Number(server.range.closing.cash);
  let field = byId('cashbook-counted', dump());
  for (let i = 0; i < 6 && !(field && field.y2 < height * 0.7); i += 1) {
    shell(`input swipe ${Math.round(width / 2)} ${Math.round(height * 0.7)} ${Math.round(width / 2)} ${Math.round(height * 0.45)} 300`);
    await sleep(400);
    field = byId('cashbook-counted', dump());
  }
  tap(field);
  await sleep(500);
  type(String(expected - 100));
  await sleep(300);
  hideKeyboard();
  r = await waitId('cashbook-difference', 5000);
  check(`a drawer ₹100 short is called short by ₹100 ${at}`, !!r.hit && texts(r.nodes).some((x) => x.includes('₹100') && !x.includes('₹100,')), texts(r.nodes).filter((x) => x.includes('100')).join(' | '));
  check(`…with Add the missing expense ${at}`, !!byId('cashbook-add-missing', dump()));
  fits(`Close the day ${at}`, width);
  if (SHOTS) shot(`cashbook-close-${size}`);

  r = await waitFor((n) => texts(n).some((x) => x.includes('Shop rent')), { timeout: 3000 });
  check(`…in dev's row words ("Expense: Shop rent") ${at}`, hi || texts().some((x) => x === 'Expense: Shop rent'), texts().filter((x) => x.includes('rent')).join(' | '));
  if (!r.hit) shell(`input swipe ${Math.round(width / 2)} ${Math.round(height * 0.7)} ${Math.round(width / 2)} ${Math.round(height * 0.3)} 300`);
  r = await waitFor((n) => texts(n).some((x) => x.includes('Shop rent')), { timeout: 5000 });
  check(`the day lists the rent expense ${at}`, !!r.hit);
  fits(`Cashbook days ${at}`, width);

  markLog();
  shell(`input swipe ${Math.round(width / 2)} ${Math.round(height * 0.3)} ${Math.round(width / 2)} ${Math.round(height * 0.9)} 300`);
  shell(`input swipe ${Math.round(width / 2)} ${Math.round(height * 0.3)} ${Math.round(width / 2)} ${Math.round(height * 0.9)} 300`);
  await sleep(500);
  tap((await scrollToId('cashbook-more')).hit);
  await sleep(500);
  r = { hit: (await scrollToId('cashbook-figures')).hit, nodes: dump() };
  check(`More details shows the four figures, money in and out the server's ${at}`, !!r.hit && texts(r.nodes).some((x) => x.includes(inr(server.range.in.total)) && x.includes(inr(server.range.out.total))), texts(r.nodes ?? []).filter((x) => x.includes('₹')).join(' | ').slice(0, 300));
  let chip = byId('cashbook-bucket-cash', dump());
  for (let i = 0; i < 4 && !chip; i += 1) {
    shell(`input swipe ${Math.round(width / 2)} ${Math.round(height * 0.7)} ${Math.round(width / 2)} ${Math.round(height * 0.4)} 300`);
    await sleep(400);
    chip = byId('cashbook-bucket-cash', dump());
  }
  tap(chip);
  await sleep(1500);
  check(`Cash asks the server for the cash bucket ${at}`, requestsSince().some((q) => q.path.includes('bucket=cash')));

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('cashbook-back', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile cashbook');
