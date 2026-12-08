#!/usr/bin/env node
/**
 * Business · writing documents on the phone, on a real emulator against the
 * real local API. A hardware shop with Mehta's credit bill for ten bags:
 *
 *  - More → Estimates → New estimate: one bag of cement, saved. The SERVER's
 *    newest estimate is read back: a draft, one line, its own ₹395 total, and
 *    the phone opens it.
 *  - Sales → Mehta's bill → Return items: two bags back, kept on the khata.
 *    Read back: a credit note issued against that bill, the bill line's
 *    returned quantity up by two, the bill's due and Mehta's Shop balance down
 *    by exactly the note's total, and the bill on the phone showing the new due
 *    without a refresh.
 *
 * Both sizes, the small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/documents.mjs [--shots]
 */
import {
  apiSignIn, back, byId, key, keyboardShown, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, rupees, screenSize, scrollToId, shell, shot, sleep, swipe, tap, texts, type, waitFor, waitId, waitText,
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
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const cement = (await http('POST', '/items', { token, key: `i1-${mobile}`, body: { name: 'Ambuja Cement 50 kg', unit_id: bag.id, selling_price: '395.00', purchase_price: '1.00', tax_code: 'GST18', opening_stock: { qty: '200', unit_cost: '1.00', as_of: weekAgo } } })).json.data;
const mehta = (await http('POST', '/parties', { token, key: `p-${mobile}`, body: { name: 'Mehta Builders', is_customer: true } })).json.data;
const shree = (await http('POST', '/parties', { token, key: `sp-${mobile}`, body: { name: 'Shree Cement Agency', is_supplier: true, is_customer: false } })).json.data;
const credit = await http('POST', '/sales/invoices?issue=true', { token, key: `s1-${mobile}`, body: { party_id: mehta.id, document_date: today, lines: [{ item_id: cement.id, qty: '10' }] } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: Mehta owes on a bill for ten bags', credit.status === 201 && Number(credit.json.data?.amount_due) > 0, JSON.stringify(credit.json?.error ?? '').slice(0, 200));
const billId = credit.json.data.id;
const lineId = credit.json.data.lines[0].id;

const getBill = async () => (await http('GET', `/sales/invoices/${billId}`, { token })).json.data;
const shopBalance = async () => Number((await http('GET', `/parties/${mehta.id}?book=shop`, { token })).json.data.shop_balance);
const onHand = async () => Number((await http('GET', `/items/${cement.id}`, { token })).json.data.on_hand);
/** Back until the tabs show: the stack is popped, never the app left. */
const toTabs = async () => {
  for (let i = 0; i < 8 && !byId('tab-sales', dump()); i += 1) {
    back();
    await sleep(700);
  }
};
const estimates = async () => (await http('GET', '/sales/estimates?page_size=50', { token })).json;

let lastCodeAt = 0;
const signIn = async () => {
  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  tap((await waitId('login-send', 10000)).hit);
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
const WORDS = { en: { newPrefix: 'New ', returnItems: 'Return items' }, hi: { newPrefix: 'नया ', returnItems: 'वापसी' } };

for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;
  const words = hi ? WORDS.hi : WORDS.en;

  await signIn();
  if (hi) {
    tap((await waitId('tab-more', 10000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
  }

  // ── Owner, 8 Dec: the greeting header — avatar, greeting, the business in bold, the bell ──
  tap((await waitId('tab-home', 10000)).hit);
  let r = await waitId('home-greeting', 15000);
  check(`Home opens on the greeting header, the business in bold ${at}`, !!r.hit && texts(r.nodes).includes('Patel Hardware') && !!byId('greeting-person', r.nodes) && !!byId('home-bell', r.nodes), texts(r.nodes ?? []).slice(0, 8).join(' | '));
  check(`…with no grid button left above it ${at}`, !byId('home-switch', r.nodes));
  fits(`Home header ${at}`, width);
  shot(`home-header-${size}${hi ? '-hi' : ''}`);
  tap(byId('home-bell', dump()));
  r = await waitId('screen-notifications', 10000);
  check(`the bell opens Notifications ${at}`, !!r.hit && (!!byId('notifications-empty', r.nodes) || !!byId('notification-row', r.nodes) || !!byId('notification-row-unread', r.nodes)), texts(r.nodes ?? dump()).slice(0, 6).join(' | '));
  fits(`Notifications ${at}`, width);
  shot(`notifications-${size}${hi ? '-hi' : ''}`);
  back();
  await waitId('home-greeting', 8000);
  tap(byId('greeting-person', dump()));
  r = await waitId('screen-my-profile', 10000);
  check(`the avatar opens Your profile ${at}`, !!r.hit);
  back();
  await waitId('home-greeting', 8000);

  // ── New estimate ──
  const before = await estimates();
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-estimates')).hit);
  r = await waitId('flow-new', 10000);
  // A hardware shop's own word for an estimate is "quotation" (BP-22): the button and the title say it alike.
  const newWord = r.hit?.desc ?? '';
  check(`Estimates offers a New button in the business's own word ("${newWord}") ${at}`, !!r.hit && newWord.startsWith(words.newPrefix) && !newWord.includes('.'), JSON.stringify(r.hit ?? {}));
  tap(r.hit);
  r = await waitText('Ambuja Cement 50 kg', 10000);
  check(`"${newWord}" opens with the shop's items, titled so, with no paid-now choice ${at}`, !!r.hit && texts(r.nodes).includes(newWord) && !byId('new-bill-pay', r.nodes), texts(r.nodes ?? []).join(' | ').slice(0, 200));
  tap(r.hit);
  tap((await waitId('bill-dock-add', 5000)).hit);
  // A quote goes to someone: the server will not send one without a customer.
  tap((await waitId('new-bill-party', 5000)).hit);
  tap((await waitText('Mehta Builders', 10000)).hit);
  r = await waitId('new-bill-save', 5000);
  fits(`${newWord} ${at}`, width);
  if (SHOTS) shot(`estimate-new-${size}`);
  tap(r.hit);
  r = await waitId('screen-flow-doc', 15000);
  const after = await estimates();
  const fresh = (after.data ?? []).find((e) => !(before.data ?? []).some((b) => b.id === e.id));
  check(`the server has one more estimate ${at}`, (after.meta?.total ?? 0) === (before.meta?.total ?? 0) + 1, `${before.meta?.total} → ${after.meta?.total}`);
  const one = fresh ? (await http('GET', `/sales/estimates/${fresh.id}`, { token })).json.data : null;
  check(`…a draft of one bag at the server's own ₹395 ${at}`, one?.status === 'draft' && one.lines?.length === 1 && Number(one.lines[0].qty) === 1 && Number(one.subtotal) === 395, JSON.stringify({ s: one?.status, l: one?.lines?.map((l) => l.qty), t: one?.subtotal }));
  check(`…for Mehta ${at}`, one?.party?.id === mehta.id, JSON.stringify(one?.party ?? {}));
  check(`…and the phone opens it ${at}`, !!r.hit && texts(r.nodes).includes(rupees(one?.grand_total ?? '0')), texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | '));
  fits(`the new estimate ${at}`, width);

  // ── Edit the draft estimate: a second bag, saved with its version ──
  tap((await scrollToId('flow-doc-edit', 15000)).hit);
  r = await waitId('new-bill-line', 15000);
  check(`Edit draft reopens the estimate's own line ${at}`, !!r.hit, texts(r.nodes ?? dump()).join(' | ').slice(0, 200));
  tap(r.hit);
  tap((await waitId('bill-dock-more', 5000)).hit);
  tap((await waitId('bill-dock-add', 5000)).hit);
  tap((await waitId('new-bill-save', 5000)).hit);
  r = await waitId('screen-flow-doc', 15000);
  const edited = (await http('GET', `/sales/estimates/${fresh?.id}`, { token })).json.data;
  check(`the server's estimate now has two bags, a newer version, still a draft ${at}`, Number(edited?.lines?.[0]?.qty) === 2 && edited.version > one.version && edited.status === 'draft', JSON.stringify({ q: edited?.lines?.map((l) => l.qty), v: [one?.version, edited?.version], s: edited?.status }));
  check(`…and the phone shows its new total ${at}`, !!r.hit && texts(r.nodes).includes(rupees(edited?.grand_total ?? '0')), texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | '));

  // ── Send it (the server converts only a sent estimate), then convert: a DRAFT bill, finished on the phone ──
  check(`a draft estimate offers no Convert ${at}`, !byId('flow-doc-convert', dump()));
  tap((await scrollToId('flow-doc-send', 15000)).hit);
  await scrollToId('flow-doc-convert', 15000);
  const sent = (await http('GET', `/sales/estimates/${fresh?.id}`, { token })).json.data;
  check(`Mark sent numbers it on the server ${at}`, sent?.status === 'sent' && !!sent.number, JSON.stringify({ s: sent?.status, n: sent?.number }));
  tap((await scrollToId('flow-doc-convert', 15000)).hit);
  await waitId('flow-doc-confirm', 8000);
  await sleep(900); // the sheet slides up: a tap before it settles lands on nothing
  tap(byId('flow-doc-confirm', dump()));
  r = await waitId('bill-edit', 15000);
  const converted = (await http('GET', `/sales/estimates/${fresh?.id}`, { token })).json.data;
  const draftBillId = converted?.links?.converted_to?.id;
  check(`converting makes a draft bill the phone offers to edit ${at}`, !!r.hit && !!draftBillId, JSON.stringify(converted?.links ?? {}).slice(0, 200));
  tap(r.hit);
  await waitId('new-bill-line', 15000);
  tap((await waitId('new-bill-save', 5000)).hit);
  r = await waitFor((n) => !!byId('screen-bill', n) && !byId('bill-edit', n), { timeout: 15000 });
  const issuedBill = draftBillId ? (await http('GET', `/sales/invoices/${draftBillId}`, { token })).json.data : null;
  check(`…issued to Mehta on the khata at the quoted total ${at}`, ['issued', 'overdue'].includes(issuedBill?.status) && issuedBill.party?.id === mehta.id && issuedBill.grand_total === edited?.grand_total, JSON.stringify({ s: issuedBill?.status, p: issuedBill?.amount_paid, t: issuedBill?.grand_total, e: edited?.grand_total }));
  check(`…and the phone shows it issued ${at}`, !!r.hit && texts(r.nodes).includes(rupees(issuedBill?.grand_total ?? '0')), texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | '));
  fits(`the issued draft ${at}`, width);

  // ── Return items from Mehta's bill ──
  await toTabs();
  tap((await waitId('tab-sales', 10000)).hit);
  // Two Mehta bills now (the converted quote too): open the seeded one by its number.
  r = await waitFor((n) => n.find((x) => x.id === 'bill-row' && (x.desc ?? '').includes(credit.json.data.number)), { timeout: 15000 });
  tap(r.hit);
  await waitId('screen-bill', 10000);
  const billBefore = await getBill();
  const balBefore = await shopBalance();
  r = await scrollToId('bill-return', 15000);
  check(`the bill offers ${words.returnItems} ${at}`, !!r.hit && texts(r.nodes).includes(words.returnItems), JSON.stringify(r.hit ?? {}));
  tap(r.hit);
  r = await waitId(`credit-qty-${lineId}`, 8000);
  tap(r.hit);
  type('2');
  await sleep(400);
  // Scrolling the sheet puts the keyboard away (Back and Escape would close the sheet), then Issue is in reach.
  const inView = (h) => !!h && h.y2 > h.y1 + 20;
  for (let i = 0; i < 4 && (keyboardShown() || !inView((r = await waitId('credit-issue', 1500)).hit)); i += 1) {
    const sheet = byId('action-sheet', dump());
    swipe(Math.round(width / 2), sheet.y2 - 80, Math.round(width / 2), sheet.y1 + 200, 400);
    await sleep(700);
  }
  check(`the keyboard is away once the sheet is scrolled ${at}`, !keyboardShown());
  fits(`${words.returnItems} ${at}`, width);
  if (SHOTS) shot(`return-${size}`);
  r = await waitId('credit-issue', 3000);
  tap(r.hit);
  r = await waitId('screen-flow-doc', 15000);
  check(`issuing opens the credit note ${at}`, !!r.hit, texts(r.nodes ?? dump()).join(' | ').slice(0, 200));
  const billAfter = await getBill();
  const balAfter = await shopBalance();
  const notes = (await http('GET', '/sales/credit-notes?page_size=50', { token })).json.data ?? [];
  const note = notes.find((n) => n.status !== 'draft' && Math.abs(Number(billBefore.amount_due) - Number(billAfter.amount_due) - Number(n.grand_total)) < 0.01);
  const returned = (l) => Number(l.lines.find((x) => x.id === lineId).returned_qty);
  check(`the server's bill line has two more bags back ${at}`, returned(billAfter) - returned(billBefore) === 2, `${returned(billBefore)} → ${returned(billAfter)}`);
  check(`…the bill's due fell by exactly the credit note's total ${at}`, !!note, `${billBefore.amount_due} → ${billAfter.amount_due} | ${notes.map((n) => `${n.status}:${n.grand_total}`).join(',')}`);
  check(`…and so did Mehta's Shop khata ${at}`, !!note && Math.abs(balBefore - balAfter - Number(note.grand_total)) < 0.01, `${balBefore} → ${balAfter}`);
  check(`the credit note on the phone shows the server's total ${at}`, !!note && texts(r.nodes ?? dump()).includes(rupees(note.grand_total)), texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | '));
  back();
  r = await waitFor((n) => !!byId('screen-bill', n) && texts(n).includes(rupees(billAfter.amount_due)), { timeout: 10000 });
  check(`…and the bill shows its new due without a refresh ${at}`, !!r.hit, texts(r.nodes ?? dump()).filter((x) => x.startsWith('₹')).join(' | '));

  // ── A new purchase bill: five bags in from Shree, recorded ──
  await toTabs();
  const stockBefore = await onHand();
  const billsBefore = (await http('GET', '/purchases/bills?page_size=50', { token })).json.meta?.total ?? 0;
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-purchases')).hit);
  tap((await waitId('purchases-new', 10000)).hit);
  tap((await waitId('new-purchase-supplier', 10000)).hit);
  tap((await waitText('Shree Cement Agency', 10000)).hit);
  tap((await waitText('Ambuja Cement 50 kg', 10000)).hit);
  r = await waitId('line-qty', 8000);
  tap(r.hit);
  await sleep(500);
  key(123);
  for (let i = 0; i < 4; i += 1) key(67);
  type('5');
  await sleep(400);
  tap((await waitId('line-keep', 5000)).hit);
  await sleep(600);
  check(`the purchase line reads five bags ${at}`, texts(dump()).some((x) => x.startsWith('5 ')), texts(dump()).join(' | ').slice(0, 200));
  fits(`New purchase ${at}`, width);
  if (SHOTS) shot(`purchase-new-${size}`);
  tap((await waitId('new-purchase-save', 5000)).hit);
  r = await waitId('screen-purchase', 20000);
  const bills = (await http('GET', '/purchases/bills?page_size=50', { token })).json;
  const bought = (bills.data ?? []).find((b) => b.party?.id === shree.id && b.status !== 'draft' && b.status !== 'void' && Number(b.grand_total) > 0);
  check(`the server has one more purchase bill, recorded from Shree ${at}`, (bills.meta?.total ?? 0) === billsBefore + 1 && !!bought, `${billsBefore} → ${bills.meta?.total} | ${(bills.data ?? []).map((b) => b.status).join(',')}`);
  check(`…and five bags went onto the shelf ${at}`, (await onHand()) - stockBefore === 5, `${stockBefore} → ${await onHand()}`);
  check(`…and the phone opens it with the server's total ${at}`, !!r.hit && !!bought && texts(r.nodes).some((x) => x.replace(/[₹,]/g, '') === String(Math.round(Number(bought.grand_total))) || x === rupees(bought.grand_total)), texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | '));

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    await toTabs();
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile documents');
