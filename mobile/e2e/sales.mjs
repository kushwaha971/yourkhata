#!/usr/bin/env node
/**
 * Business · Sales on a real emulator against the real local API. A hardware
 * shop with a credit bill and a cash bill today and one yesterday opens Sales:
 * this month's billed / due / count on screen are the server's `meta.totals`,
 * read independently and compared; the search and the Filters period are
 * asserted on the NETWORK and against the server's own list; a new
 * walk-in bill is written on the phone and the SERVER's copy is read back
 * (paid in full, the right quantity, its own total); Got money on the credit
 * bill makes the server call it paid and moves the party's balance by exactly
 * that. Both sizes, the small one in Hindi, measured: nothing may run past
 * the screen.
 *
 *   node e2e/sales.mjs [--shots]
 */
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog,
  otpFor, overflow, requestsSince, reset, rupees, screenSize, shell, shot, sleep, swipe, tap, texts, type, waitFor, waitId, waitText,
  scrollToId, typeInto, hideKeyboard,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
// The opening stock is a week old, so yesterday had stock to sell.
const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const item = async (name, price, k) =>
  (await http('POST', '/items', { token, key: `${k}-${mobile}`, body: { name, unit_id: bag.id, selling_price: price, purchase_price: '1.00', tax_code: 'GST18', opening_stock: { qty: '200', unit_cost: '1.00', as_of: weekAgo } } })).json.data;
const cement = await item('Ambuja Cement 50 kg', '395.00', 'i1');
const rods = await item('Steel Rods 8 mm', '120.00', 'i2');
const mehta = (await http('POST', '/parties', { token, key: `p-${mobile}`, body: { name: 'Mehta Builders', is_customer: true } })).json.data;
const issue = (body, k) => http('POST', '/sales/invoices?issue=true', { token, key: `${k}-${mobile}`, body });
const credit = await issue({ party_id: mehta.id, document_date: today, lines: [{ item_id: cement.id, qty: '10' }] }, 's1');
await issue({ document_date: today, lines: [{ item_id: rods.id, qty: '2' }], payment: { mode_breakup: [{ mode: 'cash', amount: '240.00' }] } }, 's2');
const past = await issue({ document_date: yesterday, lines: [{ item_id: rods.id, qty: '5' }], payment: { mode_breakup: [{ mode: 'cash', amount: '600.00' }] } }, 's3');
// A saved, unissued bill: the website lists it as Draft and opens it in the editor.
const sharma = (await http('POST', '/parties', { token, key: `p2-${mobile}`, body: { name: 'Sharma Paints', is_customer: true } })).json.data;
const draft = await http('POST', '/sales/invoices', { token, key: `d1-${mobile}`, body: { party_id: sharma.id, document_date: today, lines: [{ item_id: cement.id, qty: '3' }] } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const monthStart = `${today.slice(0, 8)}01`;
const rangeList = async (from, to, q = '') => (await http('GET', `/sales/invoices?book=shop&date_from=${from}&date_to=${to}${q ? `&q=${encodeURIComponent(q)}` : ''}`, { token })).json;
const dayList = async (d) => (await http('GET', `/sales/invoices?book=shop&date_from=${d}&date_to=${d}`, { token })).json;
check('seed: a credit bill and a cash bill today, one yesterday', credit.status === 201 && past.status === 201 && (await dayList(today)).meta?.totals?.count === 2, JSON.stringify(past.json).slice(0, 200));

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
  if (SHOTS) shot(`login-code-${shell('wm size').trim().split(' ').pop()}`);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump()));
  type(code);
  return waitId('screen-business-home', 30000);
};
// A row below the fold on the small screen: scroll the list until it shows.
const scrollTo = async (text, width) => {
  for (let i = 0; i < 4; i += 1) {
    const r = await waitText(text, 1500);
    if (r.hit) return r;
    swipe(Math.round(width / 2), 1000, Math.round(width / 2), 500, 400);
    await sleep(600);
  }
  return waitText(text, 2000);
};
/** A text node that CONTAINS this — the totals line reads "Billed ₹12,400 · ". */
const waitHas = (text, timeout) => waitFor((n) => n.find((x) => x.text?.includes(text)), { timeout });
const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};
const W = { en: { walkIn: 'Quick sale', due: 'Due', part: 'Part paid', paid: 'Paid' }, hi: { walkIn: 'तुरंत बिक्री', due: 'बाकी', part: 'कुछ चुका', paid: 'चुका' } };

for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;
  const w = hi ? W.hi : W.en;

  await signIn();
  if (hi) {
    tap((await waitId('tab-more', 10000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
  }
  markLog();
  tap((await waitId('tab-sales', 10000)).hit);
  let totals = (await rangeList(monthStart, today)).meta.totals;
  let r = await waitHas(rupees(totals.grand_total), 15000);
  const line = () => texts(dump()).join(' ');
  check(`Bills opens on this month, billed = the server's ${at}`, !!r.hit && !!byId('screen-sales', r.nodes), line().slice(0, 300));
  check(`…its count and due are the server's too ${at}`, line().includes(` ${totals.count} `) && line().includes(rupees(totals.amount_due)), `${totals.count} ${totals.amount_due} | ${line().slice(0, 200)}`);
  check(`…under a Today heading, no day strip ${at}`, byId('sales-day', dump())?.text === (hi ? 'आज' : 'Today') && !byId(`sales-day-${yesterday}`, dump()), line().slice(0, 200));
  check(`the quick-sale bill is listed, Paid ${at}`, !!byText(w.walkIn, r.nodes) && texts(r.nodes).includes(w.paid), texts(r.nodes).join(' | ').slice(0, 300));
  const m = await scrollTo('Mehta Builders', width);
  // Due on the first run; Part paid on the second, after the first run's ₹1,000.
  check(`…and Mehta's credit bill, still owing ${at}`, !!m.hit && (texts(m.nodes).includes(w.due) || texts(m.nodes).includes(w.part)), texts(m.nodes ?? []).join(' | ').slice(0, 300));
  check(`the list asked for this month's Shop bills ${at}`, requestsSince().some((q) => q.path.includes('/sales/invoices?') && q.path.includes(`date_from=${monthStart}`) && q.path.includes(`date_to=${today}`) && q.path.includes('book=shop')));
  fits(`Bills ${at}`, width);
  if (SHOTS) shot(`sales-${size}`);

  // Search by name: the network carries q, the screen shows exactly the server's matches.
  markLog();
  tap(byId('sales-search', dump()));
  type('Mehta');
  const found = await rangeList(monthStart, today, 'Mehta');
  r = await waitHas(rupees(found.meta.totals.grand_total), 10000);
  check(`search asks the server with q and shows its total ${at}`, !!r.hit && requestsSince().some((q) => q.path.includes('q=Mehta')), line().slice(0, 200));
  check(`…and only Mehta's bills ${at}`, !byText(w.walkIn, dump()) && found.data.every((b) => b.party?.name === 'Mehta Builders'), line().slice(0, 200));
  if (SHOTS) shot(`sales-search-${size}`);
  tap(byId('sales-search', dump()));
  shell('input keyevent KEYCODE_MOVE_END');
  for (let i = 0; i < 5; i += 1) shell('input keyevent KEYCODE_DEL');
  shell('input keyevent KEYCODE_BACK');
  await waitHas(rupees(totals.grand_total), 10000);

  // Filters → Yesterday: nothing is asked until Apply; then yesterday's own total.
  tap((await waitId('sales-filter', 5000)).hit);
  tap((await waitId('sales-period-yesterday', 5000)).hit);
  markLog();
  await sleep(800);
  check(`a period chip is a draft until Apply ${at}`, !requestsSince().some((q) => q.path.includes('/sales/invoices?')));
  if (SHOTS) shot(`sales-filter-${size}`);
  tap(byId('sales-filter-apply', dump()));
  const yTotal = (await dayList(yesterday)).meta.totals.grand_total;
  r = await waitHas(rupees(yTotal), 10000);
  check(`Yesterday asks the server for yesterday and shows its total ${at}`, !!r.hit && requestsSince().some((q) => q.path.includes(`date_from=${yesterday}`) && q.path.includes(`date_to=${yesterday}`)), line().slice(0, 200));
  check(`…and the Filters button counts one ${at}`, line().includes('1'));
  tap((await waitId('sales-filter', 5000)).hit);
  tap((await waitId('sales-filter-reset', 5000)).hit);
  tap(byId('sales-filter-apply', dump()));
  await waitText('Mehta Builders', 10000);

  // Between dates (the website's `custom`): a reversed pair is refused with nothing asked; then yesterday → today.
  const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  tap((await waitId('sales-filter', 5000)).hit);
  await typeInto('sales-from', dmy(today));
  await typeInto('sales-to', dmy(yesterday));
  markLog();
  tap((await scrollToId('sales-filter-apply', 5000)).hit);
  r = await waitFor((n) => !!byId('sales-from-error', n) || texts(n).some((x) => /From must|से" की तारीख/.test(x)), { timeout: 5000 });
  check(`a reversed pair is refused on the phone, nothing asked ${at}`, !!r.hit && !requestsSince().some((q) => q.path.includes('/sales/invoices?')), texts(r.nodes ?? []).join(' | ').slice(0, 200));
  if (SHOTS) shot(`sales-between-error-${size}`);
  await typeInto('sales-to', '');
  for (let i = 0; i < 12; i += 1) shell('input keyevent KEYCODE_DEL');
  type(dmy(today));
  await typeInto('sales-from', '');
  for (let i = 0; i < 12; i += 1) shell('input keyevent KEYCODE_DEL');
  type(dmy(yesterday));
  if (SHOTS) shot(`sales-between-${size}`);
  markLog();
  tap((await scrollToId('sales-filter-apply', 5000)).hit);
  const both = (await rangeList(yesterday, today)).meta.totals;
  r = await waitFor((n) => texts(n).some((x) => x.includes(`${dmy(yesterday)} – ${dmy(today)}`)) && texts(n).some((x) => x.includes(rupees(both.grand_total))), { timeout: 10000 });
  check(`Between dates asks the server for exactly that range and shows its total ${at}`, !!r.hit && requestsSince().some((q) => q.path.includes(`date_from=${yesterday}`) && q.path.includes(`date_to=${today}`)), `${both.count} ${both.grand_total} | ${line().slice(0, 200)}`);
  fits(`bills between dates ${at}`, width);
  tap((await waitId('sales-filter', 5000)).hit);
  tap((await waitId('sales-filter-reset', 5000)).hit);
  tap(byId('sales-filter-apply', dump()));
  await waitText('Mehta Builders', 10000);

  // The saved draft: the server's Bills list (tab all) leaves drafts out (SAL-08 BR-1), and so does the website.
  const listed = (await rangeList(monthStart, today)).data.some((x) => x.id === draft.json.data?.id);
  check(`a saved draft is not on Bills, as on the website ${at}`, draft.status === 201 && !listed && !byText('Sharma Paints', dump()), texts(dump()).join(' | ').slice(0, 200));

  // A new walk-in bill: Ambuja × 2, paid now.
  tap((await waitId('sales-new', 8000)).hit);
  r = await waitText('Ambuja Cement 50 kg', 10000);
  check(`New bill opens with the shop's items ${at}`, !!r.hit && !!byId('screen-new-bill', r.nodes), texts(r.nodes ?? []).join(' | ').slice(0, 200));
  tap(r.hit);
  tap((await waitId('bill-dock-more', 5000)).hit);
  await sleep(300);
  check(`the teal dock counts to 2 ${at}`, byId('bill-dock-qty', dump())?.text === '2');
  fits(`New bill with the dock ${at}`, width);
  if (SHOTS) shot(`new-bill-${size}`);
  tap(byId('bill-dock-add', dump()));
  await sleep(300);
  fits(`New bill ready to save ${at}`, width);
  const countBefore = (await dayList(today)).meta.totals.count;
  tap(byId('new-bill-save', dump()));
  r = await waitId('bill-total', 20000);
  const newest = (await http('GET', `/sales/invoices?book=shop&date_from=${today}&date_to=${today}&ordering=-number&page_size=1`, { token })).json.data?.[0];
  const saved = newest ? (await http('GET', `/sales/invoices/${newest.id}`, { token })).json.data : null;
  check(`the server has one more bill ${at}`, (await dayList(today)).meta.totals.count === countBefore + 1);
  check(`…a walk-in bill, paid in full, for 2 bags ${at}`, !!saved && saved.party === null && saved.status === 'paid' && saved.amount_due === '0.00' && saved.lines?.[0]?.qty === '2.000', JSON.stringify(saved && { s: saved.status, due: saved.amount_due, q: saved.lines?.[0]?.qty }));
  check(`…and the phone shows the server's total ${at}`, !!saved && texts().includes(rupees(saved.grand_total)), `${saved?.grand_total} | ${texts().join(' | ').slice(0, 200)}`);
  fits(`a bill ${at}`, width);
  if (SHOTS) shot(`bill-${size}`);
  tap(byId('bill-back', dump()));

  // Got money on Mehta's credit bill.
  await waitId('screen-sales', 10000);
  r = await scrollTo('Mehta Builders', width);
  tap(r.hit);
  await waitId('bill-got', 10000);
  // The Shop's balance (DEC-019): `balance` is the Money Book's and never sees a bill.
  const before = (await http('GET', `/parties/${mehta.id}?book=shop`, { token })).json.data.shop_balance;
  const bill = (await http('GET', `/sales/invoices/${credit.json.data.id}`, { token })).json.data;
  if (SHOTS) shot(`bill-due-${size}`);
  tap(byId('bill-got', dump()));
  await waitId('screen-bill-pay', 8000);
  // A part of it: the second run pays what the first left.
  const part = hi ? Number(bill.amount_due) : 1000;
  for (let i = 0; i < 6; i += 1) tap(byId('key-del', dump()));
  for (const k of String(part)) tap(byId(`key-${k}`, dump()));
  fits(`Got money on a bill ${at}`, width);
  tap(byId('entry-save', dump()));
  await waitId('screen-bill', 15000);
  await sleep(1500);
  const afterBill = (await http('GET', `/sales/invoices/${bill.id}`, { token })).json.data;
  const after = (await http('GET', `/parties/${mehta.id}?book=shop`, { token })).json.data.shop_balance;
  check(`Got money ₹${part} came off the bill on the server ${at}`, Number(bill.amount_due) - Number(afterBill.amount_due) === part, `${bill.amount_due} → ${afterBill.amount_due}`);
  check(`…and off Mehta's khata by exactly that ${at}`, Number(before) - Number(after) === part, `${before} → ${after}`);
  r = await waitFor((n) => (afterBill.amount_due === '0.00' ? !byId('bill-got', n) : !!byText(rupees(afterBill.amount_due), n)), { timeout: 10000 });
  check(`…and the bill on the phone shows what is left ${at}`, !!r.hit, texts(r.nodes ?? dump()).join(' | ').slice(0, 200));

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('bill-back', 8000)).hit);
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile sales');
