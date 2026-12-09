#!/usr/bin/env node
/**
 * Settle… (BP-08) on a real emulator against the real local API. Verma is
 * both a customer (a bill on credit) and a supplier (a recorded purchase
 * bill), so Customers offers Settle… on his row and Remind on nobody else's
 * figure but Mehta's. The sheet's two figures and its cap are compared with
 * the server's own `GET /payments/shop-settlements`; settling ₹1,000 must move
 * BOTH of the server's balances by exactly ₹1,000 and nothing else, and the
 * row must say so without a pull to refresh. Both sizes, the small one in
 * Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/settle.mjs [--shots]
 */
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch,
  otpFor, overflow, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
  scrollToId,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const verma = (await http('POST', '/parties', { token, key: `v-${mobile}`, body: { name: 'Verma Traders', is_customer: true, is_supplier: true, mobile: '+919826044556' } })).json.data;
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const cement = (await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Cement', unit_id: bag.id, selling_price: '400.00', purchase_price: '1.00', tax_code: 'GST18', opening_stock: { qty: '500', unit_cost: '1.00', as_of: weekAgo } } })).json.data;
await http('POST', '/sales/invoices?issue=true', { token, key: `s-${mobile}`, body: { party_id: verma.id, document_date: today, lines: [{ item_id: cement.id, qty: '20' }] } });
await http('POST', '/sales/invoices?issue=true', { token, key: `s2-${mobile}`, body: { party_id: verma.id, document_date: today, lines: [{ item_id: cement.id, qty: '20' }] } });
const pb = (await http('POST', '/purchases/bills', { token, body: { party_id: verma.id, supplier_invoice_number: 'V-1', document_date: today, lines: [{ item_id: cement.id, qty: '20', unit_cost: '300.00' }] } })).json.data;
await http('POST', `/purchases/bills/${pb.id}/record`, { token, key: `pb-${mobile}`, body: pb.version != null ? { version: pb.version } : {} });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const figures = async () => (await http('GET', `/payments/shop-settlements?party_id=${verma.id}`, { token })).json.data;
const seed = await figures();
check('seed: Verma owes the shop and is owed by it', Number(seed?.customer_balance) > 0 && Number(seed?.supplier_balance) > 0, JSON.stringify(seed && { c: seed.customer_balance, s: seed.supplier_balance, m: seed.max_amount }));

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
const has = (s) => texts(dump()).some((x) => x.includes(s));

for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;

  await signIn();
  if (hi) {
    tap((await waitId('tab-more', 10000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
  }
  for (let i = 0; i < 3 && !byId('screen-parties', dump()); i += 1) {
    tap((await waitId('tab-parties', 10000)).hit);
    await waitId('screen-parties', 5000);
  }
  let r = await waitFor((n) => !!byText('Verma Traders', n) && !!byId('party-settle', n), { timeout: 15000 });
  check(`Verma, owing both ways, is offered Settle… ${at}`, !!r.hit && !byId('party-remind', r.nodes), texts(r.nodes).join(' | ').slice(0, 200));
  const before = await figures();
  tap(byId('party-settle', dump()));
  r = await waitFor((n) => !!byId('settle-amount', n), { timeout: 10000 });
  check(`the sheet shows the server's two balances ${at}`, !!r.hit && has(rupees(before.customer_balance)) && has(rupees(before.supplier_balance)), `${before.customer_balance}/${before.supplier_balance} | ${texts(r.nodes).join(' | ').slice(0, 200)}`);
  check(`…and starts at the server's cap, the smaller one ${at}`, byId('settle-amount', dump())?.text === before.max_amount, `${byId('settle-amount', dump())?.text} vs ${before.max_amount}`);
  fits(`Settle sheet ${at}`, width);
  if (SHOTS) shot(`settle-${size}`);

  // ₹1,000, typed.
  tap(byId('settle-amount', dump()));
  shell('input keyevent KEYCODE_MOVE_END');
  for (let i = 0; i < 12; i += 1) shell('input keyevent KEYCODE_DEL');
  type('1000');
  shell('input keyevent KEYCODE_BACK');
  await sleep(600);
  check(`the button says Settle ₹1,000 ${at}`, (byId('settle-confirm', dump())?.text ?? texts(dump()).join(' ')).includes(rupees('1000.00')) || has(rupees('1000.00')));
  tap(byId('settle-confirm', dump()));
  r = await waitFor((n) => !!byId('settle-result', n), { timeout: 15000 });
  check(`the phone says it is settled ${at}`, !!r.hit, texts(r.nodes).join(' | ').slice(0, 200));
  if (SHOTS) shot(`settle-done-${size}`);
  const after = await figures();
  check(`the server's customer balance fell by exactly ₹1,000 ${at}`, Math.abs(Number(before.customer_balance) - Number(after.customer_balance) - 1000) < 0.001, `${before.customer_balance} → ${after.customer_balance}`);
  check(`…and its supplier balance too ${at}`, Math.abs(Number(before.supplier_balance) - Number(after.supplier_balance) - 1000) < 0.001, `${before.supplier_balance} → ${after.supplier_balance}`);
  tap(byId('settle-done', dump()));
  r = await waitFor((n) => texts(n).some((x) => x.includes(rupees(after.customer_balance))), { timeout: 10000 });
  check(`the row shows the new figure without a refresh ${at}`, !!r.hit, `${after.customer_balance} | ${texts(r.nodes).join(' | ').slice(0, 200)}`);
  // The person page offers Settle too (the website's ⋯ menu on `PartyDetailPageContent`).
  tap(byText('Verma Traders', dump()));
  r = await waitFor((n) => !!byId('party-settle-both', n), { timeout: 15000 });
  check(`Verma's own page offers Settle ${at}`, !!r.hit, texts(r.nodes).join(' | ').slice(0, 200));
  const pageBefore = byId('party-balance', r.nodes)?.text;
  if (SHOTS) shot(`settle-page-${size}`);
  if (r.hit) {
    fits(`person page ${at}`, width);
    tap(byId('party-settle-both', dump()));
    r = await waitFor((n) => !!byId('settle-amount', n), { timeout: 15000 });
    const b2 = await figures();
    tap(byId('settle-amount', dump()));
    shell('input keyevent KEYCODE_MOVE_END');
    for (let i = 0; i < 12; i += 1) shell('input keyevent KEYCODE_DEL');
    type('500');
    shell('input keyevent KEYCODE_BACK');
    await sleep(600);
    tap(byId('settle-confirm', dump()));
    r = await waitFor((n) => !!byId('settle-result', n), { timeout: 15000 });
    const a2 = await figures();
    check(`settled ₹500 from the person page, both server balances moved by exactly that ${at}`, !!r.hit && Math.abs(Number(b2.customer_balance) - Number(a2.customer_balance) - 500) < 0.001 && Math.abs(Number(b2.supplier_balance) - Number(a2.supplier_balance) - 500) < 0.001, `${b2.customer_balance}/${b2.supplier_balance} → ${a2.customer_balance}/${a2.supplier_balance}`);
    tap(byId('settle-done', dump()));
    // Settling takes the same off both sides, so the page's NET figure must stay what the server's two make.
    const net = rupees((Number(a2.customer_balance) - Number(a2.supplier_balance)).toFixed(2));
    r = await waitFor((n) => byId('party-balance', n)?.text === net, { timeout: 10000 });
    check(`the page's net figure still matches the server (${net}) ${at}`, !!r.hit && pageBefore === net, `${pageBefore} → ${byId('party-balance', dump())?.text} vs ${net}`);
    tap(byId('party-back', dump()));
    await sleep(800);
  }
  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
}

shell('wm size reset');
shell('wm density reset');
finish('mobile settle');
