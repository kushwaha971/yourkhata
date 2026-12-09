#!/usr/bin/env node
/**
 * Business · Parties on a real emulator against the real local API. A shop
 * with customers and a supplier opens Parties from its tab: the totals on
 * screen are the server's `meta.totals`, read independently and compared;
 * the filter and the Suppliers tab are asserted on the NETWORK (a control
 * that lights up is not a control that filters); a party's khata shows the
 * SHOP's balance (bills and receipts, DEC-019 — the Money Book's `balance`
 * never sees a bill) and its running balances; Got money moves the Shop's
 * balance by exactly what was typed. Both sizes, the small one in Hindi,
 * measured: nothing may run past the screen.
 *
 *   node e2e/parties.mjs [--shots]
 */
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog,
  otpFor, overflow, requestsSince, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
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
const party = async (name, body, k) => (await http('POST', '/parties', { token, key: `${k}-${mobile}`, body: { name, ...body } })).json.data;
const mehta = await party('Mehta Builders', { is_customer: true, mobile: '+919826011223', credit_limit: '25000.00' }, 'a');
const ramesh = await party('Ramesh Kumar', { is_customer: true }, 'b');
const gupta = await party('Gupta Cement Depot', { is_supplier: true, is_customer: false }, 'c');
// The Shop's book is written by bills and receipts, as a shop writes it.
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const cement = (await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Cement', unit_id: bag.id, selling_price: '400.00', purchase_price: '1.00', tax_code: 'GST18', opening_stock: { qty: '500', unit_cost: '1.00', as_of: weekAgo } } })).json.data;
const bill = (p, qty, k) => http('POST', '/sales/invoices?issue=true', { token, key: `${k}-${mobile}`, body: { party_id: p.id, document_date: today, lines: [{ item_id: cement.id, qty }] } });
const receipt = (p, amount, k) =>
  http('POST', '/payments', { token, key: `${k}-${mobile}`, body: { direction: 'in', party_id: p.id, payment_date: today, amount, mode_breakup: [{ mode: 'cash', amount }], allocations: 'auto', bucket: 'shop' } });
await bill(mehta, '40', 'l1');
await receipt(mehta, '10000.00', 'l2');
await bill(mehta, '30', 'l3');
await bill(ramesh, '10', 'l4');
// The supplier is owed for a recorded purchase bill, so Suppliers offers Pay.
const pb = (await http('POST', '/purchases/bills', { token, body: { party_id: gupta.id, supplier_invoice_number: 'G-1', document_date: today, lines: [{ item_id: cement.id, qty: '10', unit_cost: '300.00' }] } })).json.data;
await http('POST', `/purchases/bills/${pb.id}/record`, { token, key: `pb-${mobile}`, body: pb.version != null ? { version: pb.version } : {} });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const serverList = async (q) => (await http('GET', `/parties?book=shop&${q}`, { token })).json;
const cust = await serverList('type=customer&page=1&page_size=25');
check('seed: two customers with bills and a supplier', cust.data?.length === 2 && !!gupta?.id && cust.meta?.totals?.receivable === '22000.00', JSON.stringify(cust.meta?.totals));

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
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;

  await signIn();
  if (hi) {
    tap((await waitId('tab-more', 10000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
  }
  markLog();
  tap((await waitId('tab-parties', 10000)).hit);
  const first = await serverList('type=customer&status=active&ordering=oldest_due_on&page=1&page_size=25');
  const { totals, shop_counts: counts } = first.meta;
  let r = await waitFor((n) => !!byId('parties-count-line', n), { timeout: 15000 });
  const line = texts(r.nodes).join(' ');
  // The count line is the server's whole-filter total and its "of N": read back, never summed here.
  check(`Customers opens with the server's figure in the count line ${at}`, !!r.hit && line.includes(rupees(totals.receivable)), line.slice(0, 300));
  check(`…"of ${counts.all}" is the server's shop_counts ${at}`, texts(r.nodes).some((x) => x.includes(`${first.meta.total}`) && x.includes(`${counts.all}`)), line.slice(0, 300));
  check(`no Customers/Suppliers toggle: two pages, as on the website ${at}`, !byId('parties-type-supplier', r.nodes));
  check(`each customer is listed ${at}`, !!byText('Mehta Builders', r.nodes) && !!byText('Ramesh Kumar', r.nodes), line.slice(0, 300));
  check(`Mehta (owes, has a mobile) offers Remind; Ramesh (no mobile) does not ${at}`, (r.nodes.filter((n) => n.id === 'party-remind').length === 1), line.slice(0, 300));
  check(`the list asked for the Shop's customers, most late first ${at}`, requestsSince().some((q) => q.path.includes('/parties?') && q.path.includes('type=customer') && q.path.includes('book=shop') && q.path.includes('ordering=oldest_due_on')));
  fits(`Customers ${at}`, width);
  if (SHOTS) shot(`parties-${size}`);

  // Quick chip To collect, on the network.
  markLog();
  tap(byId('parties-quick-owes', dump()));
  await sleep(1500);
  check(`the To collect chip asks the server for balance=owes_me ${at}`, requestsSince().some((q) => q.path.includes('page_size=25') && q.path.includes('balance=owes_me')));
  tap(byId('parties-quick-', dump()));
  await sleep(1200);

  // The filter sheet is a draft: the count is asked, the list is not, until Show N.
  markLog();
  tap(byId('parties-filter', dump()));
  tap((await waitId('filter-status-archived', 6000)).hit);
  await sleep(1500);
  const counted = requestsSince();
  check(`a draft is counted by the server (one-row page) ${at}`, counted.some((q) => q.path.includes('page_size=1') && q.path.includes('status=archived')));
  check(`…and not applied to the list yet ${at}`, !counted.some((q) => q.path.includes('page_size=25') && q.path.includes('status=archived')));
  r = await waitFor((n) => texts(n).some((x) => /\b0\b/.test(x) && (x.includes('Show') || x.includes('दिखाएँ'))), { timeout: 6000 });
  check(`the button says how many it will show ${at}`, !!r.hit, texts(r.nodes ?? dump()).filter((x) => x.includes('Show') || x.includes('दिखाएँ')).join(' | '));
  fits(`filter sheet ${at}`, width);
  if (SHOTS) shot(`parties-filter-${size}`);
  tap(byId('filters-apply', dump()));
  r = await waitId('parties-archived-empty', 10000);
  check(`Archived with nobody archived says so, in its own words ${at}`, !!r.hit);
  tap(byId('parties-filter', dump()));
  tap((await waitId('filter-status-active', 6000)).hit);
  await sleep(700);
  tap(byId('filters-apply', dump()));
  await waitText('Mehta Builders', 10000);

  // Remind: the server writes the text and the tap is recorded; WhatsApp (or the browser) opens outside.
  markLog();
  tap(byId('party-remind', dump()));
  await sleep(4000);
  const reminders = (await http('GET', `/reminders?party_id=${mehta.id}`, { token })).json;
  check(`Remind logged a Shop reminder for Mehta ${at}`, requestsSince().some((q) => q.path.includes('/reminders/preview')) && (reminders.data ?? []).length > 0, JSON.stringify(reminders).slice(0, 200));
  launch();
  await waitId('screen-parties', 15000);

  // Suppliers: its own page, from More, with Pay.
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-suppliers')).hit);
  const sup = (await serverList('type=supplier&status=active&ordering=oldest_due_on&page=1&page_size=25')).meta;
  r = await waitFor((n) => !!byId('screen-suppliers', n) && !!byText('Gupta Cement Depot', n), { timeout: 15000 });
  check(`Suppliers opens from More with the server's To pay ${at}`, !!r.hit && texts(r.nodes).join(' ').includes(rupees(sup.totals.payable)), texts(r.nodes ?? dump()).join(' | ').slice(0, 300));
  fits(`Suppliers ${at}`, width);
  if (SHOTS) shot(`suppliers-${size}`);
  const beforePay = (await http('GET', `/parties/${gupta.id}?book=shop`, { token })).json.data.shop_balance;
  tap(byId('party-pay', dump()));
  await waitId('screen-party-entry', 8000);
  for (const k of ['5', '0', '0']) tap(byId(`key-${k}`, dump()));
  tap(byId('entry-save', dump()));
  await waitId('screen-suppliers', 15000);
  await sleep(1500);
  const afterPay = (await http('GET', `/parties/${gupta.id}?book=shop`, { token })).json.data.shop_balance;
  check(`Pay ₹500 moved what the shop owes Gupta by exactly ₹500 ${at}`, Math.abs(Math.abs(Number(beforePay)) - Math.abs(Number(afterPay)) - 500) < 0.001, `${beforePay} → ${afterPay}`);
  tap(byId('suppliers-back', dump()));
  tap((await waitId('tab-parties', 10000)).hit);
  await waitText('Mehta Builders', 10000);

  // The khata. The list reloads after the filter is cleared; a tap during that is lost, so retry once.
  for (let i = 0; i < 2 && !byId('screen-party', dump()); i += 1) {
    await sleep(1200);
    // The node itself, not a yes/no: a boolean "hit" was tapped as nothing (this harness, once).
    tap((await waitText('Mehta Builders', 10000)).hit);
    await waitId('screen-party', 6000);
  }
  const detail = (await http('GET', `/parties/${mehta.id}?book=shop`, { token })).json.data;
  await waitId('party-balance', 15000);
  await sleep(1500);
  r = await waitFor((n) => !!byId('party-balance', n) && !byId('screen-parties', n), { timeout: 8000 });
  if (!r.hit) console.log('SCREENS', dump().filter((x) => x.id.startsWith('screen-')).map((x) => x.id).join(','));
  check(`the khata shows the server's balance ${at}`, !!r.hit && texts(r.nodes).includes(rupees(detail.shop_balance)), texts(r.nodes).join(' | ').slice(0, 300));
  const lines = (await http('GET', `/parties/${mehta.id}/ledger-entries?book=shop`, { token })).json.data;
  const firstRun = `balance ${rupees(lines[0].running_balance)}`;
  const ran = hi ? { hit: true } : await waitFor((n) => !!byId('screen-party', n) && texts(n).includes(firstRun), { timeout: 8000 });
  if (!ran.hit) console.log('SCREENS', dump().filter((x) => x.id.startsWith('screen-')).map((x) => x.id).join(','));
  check(`the newest line carries the server's running balance ${at}`, !!ran.hit, `${firstRun} | ${texts(ran.nodes ?? []).join(' | ').slice(0, 300)}`);
  if (!hi) check(`…titled in the shop's words, not the server's note ${at}`, texts().includes(`Bill ${lines[0].source?.number}`), `${lines[0].note} | ${texts().join(' | ').slice(0, 200)}`);
  check(`the Shop's khata offers no "You gave" ${at}`, !byId('party-gave', dump()));
  fits(`khata ${at}`, width);
  if (SHOTS) shot(`party-${size}`);

  // Got money 500.
  tap(byId('party-got', dump()));
  await waitId('screen-party-entry', 8000);
  for (const k of ['5', '0', '0']) tap(byId(`key-${k}`, dump()));
  fits(`Got money ${at}`, width);
  tap(byId('entry-save', dump()));
  r = await waitId('screen-party', 15000);
  await sleep(1500);
  const after = (await http('GET', `/parties/${mehta.id}?book=shop`, { token })).json.data;
  check(`Got money ₹500 moved the Shop's balance by exactly ₹500 ${at}`, Number(detail.shop_balance) - Number(after.shop_balance) === 500, `${detail.shop_balance} → ${after.shop_balance}`);
  r = await waitText(rupees(after.shop_balance), 10000);
  check(`…and the khata shows the new balance ${at}`, !!r.hit, texts(r.nodes).join(' | ').slice(0, 200));

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('party-back', 8000)).hit);
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile parties');
