#!/usr/bin/env node
/**
 * Business · dev's Shop menu rows on a real emulator against the real API:
 * the business's own word for Estimates (the server's `words`), an estimate
 * marked accepted, a recorded purchase bill paid in part by UPI against the
 * bill, the stock summary's value and low stock's words — each checked
 * against what the SERVER then says. Both sizes, the small one in Hindi.
 *
 *   node e2e/shop-menu.mjs [--shots]
 */
import {
  rupees,
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, hideKeyboard, http, jsErrors, launch, otpFor, overflow,
  reset, screenSize, scrollToId, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
  openTab,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
const inr = (v) => `₹${Number(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
// GST-registered, so the GST summary is checked on real figures, not only its "not registered" state.
// A GSTIN belongs to one business only: a fresh one each run, from the run's mobile, with
// the standard check digit (the server refuses a bad checksum and a reused number).
const gstinFor = (digits) => {
  const C = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const body = `23AAKFM${digits.slice(-4)}B1Z`;
  let total = 0;
  [...body].forEach((ch, i) => {
    const v = C.indexOf(ch) * (i % 2 ? 2 : 1);
    total += Math.floor(v / 36) + (v % 36);
  });
  return body + C[(36 - (total % 36)) % 36];
};
const gstReg = await http('PATCH', '/tenants/current', { token, body: { gst_type: 'regular', gstin: gstinFor(mobile), state_code: '23' } });
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const cement = (await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Ambuja Cement 50 kg', unit_id: bag.id, selling_price: '395.00', purchase_price: '300.00', tax_code: 'GST18', reorder_point: '50', opening_stock: { qty: '10', unit_cost: '300.00', as_of: weekAgo } } })).json.data;
const mehta = (await http('POST', '/parties', { token, key: `c-${mobile}`, body: { name: 'Mehta Builders', is_customer: true, is_supplier: false } })).json.data;
const depot = (await http('POST', '/parties', { token, key: `s-${mobile}`, body: { name: 'Ambuja Depot', is_customer: false, is_supplier: true } })).json.data;
const est = await http('POST', '/sales/estimates', { token, key: `e-${mobile}`, body: { party_id: mehta.id, document_date: today, lines: [{ item_id: cement.id, qty: '20' }] } });
await http('POST', `/sales/estimates/${est.json.data?.id}/mark-sent`, { token, body: {} });
const pb = await http('POST', '/purchases/bills?record=true', { token, key: `pb-${mobile}`, body: { party_id: depot.id, supplier_invoice_number: 'AD/778', document_date: today, lines: [{ item_id: cement.id, qty: '10', unit_cost: '300.00' }] } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const words = me.active_tenant?.words?.en ?? {};
const estimatesWord = words['nav.estimates'] ?? 'Estimates';
const bill = async () => (await http('GET', `/purchases/bills/${pb.json.data?.id}`, { token })).json.data;
check('seed: GST-registered', gstReg.status === 200, JSON.stringify(gstReg.json?.error ?? '').slice(0, 200));
check('seed: an estimate sent, a purchase bill recorded and owed', est.status === 201 && (pb.status === 201 || pb.status === 200) && Number((await bill())?.amount_due) > 0, JSON.stringify({ e: est.json?.error, p: pb.json?.error ?? pb.json?.data?.status }).slice(0, 300));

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
const more = async (id) => {
  await openTab('more', 'screen-more');
  tap((await scrollToId(id)).hit);
};

let paid = 0;
for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;

  // The seed's access token lives fifteen minutes and a full run is longer: sign the API in again per size.
  if (lastCodeAt) {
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

  // The business's own word for Estimates, from the server's `words`.
  await openTab('more', 'screen-more');
  let r = await waitId('more-estimates', 8000);
  if (!hi) check(`More names Estimates in the business's own word ("${estimatesWord}") ${at}`, texts(r.nodes ?? dump()).includes(estimatesWord), texts(r.nodes ?? []).slice(0, 12).join(' | '));
  tap(r.hit);
  r = await waitFor((n) => texts(n).includes('Mehta Builders'), { timeout: 15000 });
  check(`the estimates list shows the server's estimate ${at}`, !!r.hit);
  fits(`Estimates ${at}`, width);
  if (SHOTS) shot(`estimates-${size}`);
  tap(r.nodes.find((n) => n.text === 'Mehta Builders'));
  r = await waitId('flow-doc-total', 10000);
  check(`the estimate's total is the server's ${at}`, !!r.hit && texts(r.nodes).some((x) => x.startsWith('₹') && x.replace(/[₹,]/g, '') === String(Math.round(Number(est.json.data.grand_total)))), texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | '));
  fits(`Estimate ${at}`, width);
  if (SHOTS) shot(`estimate-${size}`);
  if (!hi) {
    tap((await waitId('flow-doc-accept', 5000)).hit);
    await sleep(2000);
    const s = (await http('GET', `/sales/estimates/${est.json.data.id}`, { token })).json.data?.status;
    check(`Mark accepted moves it on the server ${at}`, s === 'accepted', s);
  }
  tap((await waitId('flow-doc-back', 5000)).hit);
  tap((await waitId('flow-back', 5000)).hit);

  // Purchases: pay the supplier ₹1,000 by UPI against the bill.
  await more('more-purchases');
  r = await waitFor((n) => texts(n).includes('Ambuja Depot'), { timeout: 15000 });
  check(`Purchases lists the recorded bill ${at}`, !!r.hit);
  fits(`Purchases ${at}`, width);
  if (SHOTS) shot(`purchases-${size}`);
  tap(r.nodes.find((n) => n.text === 'Ambuja Depot'));
  const before = Number((await bill()).amount_due);
  r = await waitId('purchase-due', 10000);
  check(`the bill shows what is due, the server's ${at}`, !!r.hit && texts(r.nodes).some((x) => x.replace(/[₹,]/g, '') === String(Math.round(before))), texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | '));
  if (SHOTS) shot(`purchase-${size}`);
  tap((await scrollToId('purchase-pay')).hit);
  // Mode first, then the amount, then Save: Escape inside a sheet closes the sheet.
  tap((await waitId('purchase-pay-mode-upi', 5000)).hit);
  tap((await waitId('purchase-pay-amount', 5000)).hit);
  await sleep(400);
  for (let i = 0; i < 12; i += 1) shell('input keyevent 67');
  type('1000');
  await sleep(300);
  fits(`Pay supplier ${at}`, width);
  if (SHOTS) shot(`purchase-pay-${size}`);
  // The keyboard covers Pay on a small phone; its tick pays, as a merchant would.
  shell('input keyevent 66');
  await sleep(2500);
  paid += 1000;
  const after = Number((await bill()).amount_due);
  check(`paying ₹1,000 leaves the server ₹1,000 less due ${at}`, Math.abs(before - after - 1000) < 0.01, `${before} → ${after}`);
  tap((await waitId('purchase-back', 5000)).hit);
  tap((await waitId('purchases-back', 5000)).hit);

  // Stock summary and low stock.
  await more('more-stock-summary');
  const sum = (await http('GET', '/stock/summary', { token })).json;
  r = await waitFor((n) => texts(n).includes('Ambuja Cement 50 kg'), { timeout: 15000 });
  check(`Stock summary shows the server's stock value ${at}`, !!r.hit && (sum.meta.totals.value == null || texts(r.nodes).includes(inr(sum.meta.totals.value))), `${sum.meta.totals.value} | ${texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | ')}`);
  fits(`Stock summary ${at}`, width);
  if (SHOTS) shot(`stock-summary-${size}`);
  tap((await waitId('stock-summary-back', 5000)).hit);
  await more('more-low-stock');
  r = await waitFor((n) => byId('low-stock-row', n) || byId('low-stock-empty', n), { timeout: 15000 });
  const low = (await http('GET', '/stock/low', { token })).json;
  check(`Low stock matches the server (${low.meta?.total} low) ${at}`, (low.meta?.total ?? 0) === 0 ? !!byId('low-stock-empty', r.nodes) : !!byId('low-stock-row', r.nodes), texts(r.nodes ?? []).slice(0, 10).join(' | '));
  fits(`Low stock ${at}`, width);
  if (SHOTS) shot(`low-stock-${size}`);

  // Stock count: two bags fewer on the shelf than in the books; Save sets the server's stock to it.
  tap((await waitId('low-stock-back', 5000)).hit);
  await more('more-stock-count');
  // The count is of the main place: after Move stock that is not the item's total, so the
  // shelf figure comes from the count's own "In books" (emulator, 5 Dec).
  const countId = (await http('POST', '/stock-counts/open', { token, body: {} })).json.data?.id;
  const books = Number(((await http('GET', `/stock-counts/${countId}/lines?q=Ambuja&page=1&page_size=50`, { token })).json.data ?? [])[0]?.books_qty);
  const shelfBefore = Number((await http('GET', `/items/${cement.id}`, { token })).json.data?.on_hand);
  r = await waitFor((n) => texts(n).includes('Ambuja Cement 50 kg'), { timeout: 15000 });
  tap(r.nodes.find((n) => n.text === 'Ambuja Cement 50 kg'));
  tap((await waitId('stock-count-qty', 8000)).hit);
  await sleep(400);
  for (let i = 0; i < 8; i += 1) shell('input keyevent 67');
  type(String(books - 2));
  await sleep(300);
  shell('input keyevent 66'); // the keyboard's tick saves the line
  await sleep(2000);
  fits(`Stock count ${at}`, width);
  if (SHOTS) shot(`stock-count-${size}`);
  tap((await waitId('stock-count-save', 8000)).hit);
  tap((await waitId('stock-count-confirm', 8000)).hit);
  await sleep(2500);
  const shelfAfter = Number((await http('GET', `/items/${cement.id}`, { token })).json.data?.on_hand);
  check(`Stock count saves the shelf count: ${shelfBefore} → ${shelfBefore - 2} on the server ${at}`, shelfAfter === shelfBefore - 2, `${shelfBefore} → ${shelfAfter}`);

  // Move stock: a godown named on the first visit, two bags moved into it.
  await openTab('home', 'screen-business-home');
  await more('more-move-stock');
  r = await waitFor((n) => byId('move-place-name', n) || byId('move-add-item', n), { timeout: 15000 });
  if (byId('move-place-name', r.nodes)) {
    tap(byId('move-place-name', r.nodes));
    type(`Godown${hi ? 'H' : 'E'}`);
    hideKeyboard();
    tap((await waitId('move-place-add', 5000)).hit);
  }
  tap((await waitId('move-add-item', 15000)).hit);
  tap((await waitId(`move-pick-${cement.id}`, 10000)).hit);
  const places = (await http('GET', '/locations', { token })).json.data ?? [];
  const main = places.find((p) => p.is_default) ?? places[0];
  const godown = places.find((p) => p.id !== main.id);
  const held = async () => (await http('GET', `/stock-transfers/stock?from=${main.id}&to=${godown.id}&ids=${cement.id}`, { token })).json.data?.[0];
  const pre = await held();
  tap((await scrollToId(`move-qty-${cement.id}`)).hit);
  type('2');
  hideKeyboard();
  fits(`Move stock ${at}`, width);
  if (SHOTS) shot(`move-stock-${size}`);
  tap((await waitId('move-save', 8000)).hit);
  await sleep(2500);
  const post = await held();
  check(`Move stock moves two bags on the server ${at}`, Number(post.at_from) === Number(pre.at_from) - 2 && Number(post.at_to) === Number(pre.at_to) + 2, `${pre.at_from}/${pre.at_to} → ${post.at_from}/${post.at_to}`);

  // Price lists: a new list 5% below usual price, which the server then holds.
  await openTab('home', 'screen-business-home');
  await more('more-price-lists');
  tap((await waitId('price-lists-new', 15000)).hit);
  const plName = `Wholesale ${hi ? 'H' : 'E'}`;
  tap((await waitId('price-list-name', 8000)).hit);
  type(plName.replace(' ', '%s'));
  // Next moves to the percentage, as a person fills the form (a tap missed while the sheet moved).
  shell('input keyevent 66');
  await sleep(500);
  type('-5');
  // No Escape here: inside a sheet it closes the sheet, not just the keyboard.
  await sleep(400);
  if (SHOTS) shot(`price-list-new-${size}`);
  // The keyboard covers Create on a small phone; its tick creates, as a person would press it.
  shell('input keyevent 66');
  r = await waitId('price-list-rule', 15000);
  const lists = (await http('GET', '/price-lists', { token })).json.data ?? [];
  const made = lists.find((l) => l.name === plName);
  check(`Price lists creates "${plName}" at -5% on the server ${at}`, !!made && Number(made.adjust_percent) === -5, JSON.stringify(lists.map((l) => [l.name, l.adjust_percent])));
  fits(`Price list ${at}`, width);
  if (SHOTS) shot(`price-list-${size}`);
  tap((await waitId('price-list-back', 5000)).hit);
  tap((await waitId('price-lists-back', 5000)).hit);

  // Your profile: a name saved to the account.
  await openTab('home', 'screen-business-home');
  await more('more-me');
  const myName = `Akash ${hi ? 'H' : 'E'}`;
  tap((await waitId('me-name', 10000)).hit);
  for (let i = 0; i < 40; i += 1) shell('input keyevent 67');
  type(myName.replace(' ', '%s'));
  shell('input keyevent 66'); // the keyboard's tick saves
  await sleep(2500);
  const who = (await http('GET', '/auth/me', { token })).json.data;
  check(`Your profile saves the name on the server ${at}`, (who?.user?.full_name ?? who?.user?.name ?? who?.name) === myName, JSON.stringify(who?.user ?? {}).slice(0, 160));
  fits(`Your profile ${at}`, width);
  if (SHOTS) shot(`my-profile-${size}`);
  tap((await waitId('me-back', 5000)).hit);

  // Your data: ask for a download; the server lists it. Nothing is deleted.
  const listedBefore = (await http('GET', '/tenants/current/exports', { token })).json.data ?? [];
  const exportsBefore = listedBefore.length;
  // Dev hands back an export still waiting in the queue rather than doubling it.
  const waiting = listedBefore.some((x) => ['queued', 'running'].includes(x.status));
  await more('more-data');
  tap((await waitId('data-export', 10000)).hit);
  await sleep(2500);
  const exportsNow = (await http('GET', '/tenants/current/exports', { token })).json.data ?? [];
  check(`Your data asks the server for a download ${at}`, exportsNow.length === exportsBefore + (waiting ? 0 : 1) && exportsNow.some((x) => ['queued', 'running', 'succeeded'].includes(x.status)), `${exportsBefore} → ${exportsNow.length}`);
  check(`…and the delete card is offered to the owner ${at}`, !!(await scrollToId('data-delete', 15000)).hit);
  fits(`Your data ${at}`, width);
  if (SHOTS) shot(`data-${size}`);
  tap((await waitId('data-back', 5000)).hit);

  // Sites: a contractor's site named on the phone, then a bill made from it lands on that site.
  await more('more-sites');
  const siteName = `Patil Bungalow ${hi ? 'H' : 'E'}`;
  tap((await waitId('site-new', 15000)).hit);
  tap((await waitId('site-party', 8000)).hit);
  tap((await waitId(`site-party-${mehta.id}`, 10000)).hit);
  tap((await waitId('site-name', 8000)).hit);
  type(siteName.replace(/ /g, '%s'));
  shell('input keyevent 66'); // the keyboard's Done saves
  await sleep(2500);
  let sitesNow = (await http('GET', '/sales/sites', { token })).json.data;
  const site = sitesNow?.sites?.find((x) => x.name === siteName);
  check(`New site saved on the server for Mehta Builders ${at}`, !!site && site.party.id === mehta.id, JSON.stringify(sitesNow?.sites?.map((x) => x.name)));
  tap((await waitText(siteName, 10000)).hit);
  await waitId('site-new-bill', 10000);
  fits(`A site ${at}`, width);
  if (SHOTS) shot(`site-${size}`);
  tap(byId('site-new-bill', dump()));
  tap((await waitText('Ambuja Cement 50 kg', 10000)).hit);
  tap((await waitId('bill-dock-add', 5000)).hit);
  await sleep(300);
  tap((await waitId('new-bill-save', 5000)).hit);
  await waitId('bill-total', 20000);
  const siteAfter = (await http('GET', `/sales/sites/${site.id}`, { token })).json.data;
  check(`a bill made from the site lands on it, with its due, on the server ${at}`, siteAfter?.bills === 1 && Number(siteAfter.due) > 0, JSON.stringify({ bills: siteAfter?.bills, due: siteAfter?.due }));
  tap((await waitId('bill-back', 8000)).hit);
  await sleep(800);
  const dueShown = byId('site-due', dump())?.text;
  check(`…and the site's page shows ${rupees(siteAfter.due)} without a refresh ${at}`, dueShown === rupees(siteAfter.due), dueShown);
  tap((await waitId('site-back', 5000)).hit);
  tap((await waitId('sites-back', 5000)).hit);

  // Branding: bill terms through the business settings, and an app name through branding.
  await more('more-branding');
  const terms = `Goods once sold ${hi ? 'H' : 'E'}`;
  tap((await waitId('branding-terms', 10000)).hit);
  for (let i = 0; i < 40; i += 1) shell('input keyevent 67');
  type(terms.replace(/ /g, '%s'));
  hideKeyboard();
  await sleep(400);
  tap((await scrollToId('branding-terms-save')).hit);
  await sleep(2500);
  const st = (await http('GET', '/tenants/current/settings', { token })).json.data;
  check(`Branding saves the bill terms on the server ${at}`, st?.values?.['documents.terms']?.text === terms, JSON.stringify(st?.values?.['documents.terms']));
  tap((await scrollToId('branding-more')).hit);
  const appName = `Patel ${hi ? 'Hi' : 'En'}`;
  tap((await scrollToId('branding-app-name')).hit);
  for (let i = 0; i < 40; i += 1) shell('input keyevent 67');
  type(appName.replace(/ /g, '%s'));
  hideKeyboard();
  await sleep(400);
  fits(`Branding ${at}`, width);
  if (SHOTS) shot(`branding-${size}`);
  tap((await waitId('branding-save', 5000)).hit);
  await sleep(2500);
  const br = (await http('GET', '/tenants/current/branding', { token })).json.data;
  check(`Branding saves the app name on the server ${at}`, br?.app_name === appName && br?.primary_hex === '#0E7C86', `${br?.app_name} ${br?.primary_hex}`);
  tap((await waitId('branding-back', 5000)).hit);

  // Reports → Sales register: the server's GST over this month.
  await openTab('home', 'screen-business-home');
  await more('more-reports');
  tap((await scrollToId('report-purchaseRegister')).hit);
  const month = `${today.slice(0, 7)}-01`;
  const preg = (await http('GET', `/reports/purchase-register?date_from=${month}&date_to=${today}&page=1`, { token })).json;
  r = await waitFor((n) => texts(n).includes('Ambuja Depot'), { timeout: 15000 });
  check(`Purchase register shows the server's GST for the month ${at}`, !!r.hit && texts(r.nodes).includes(inr(preg.meta.totals.tax)), `${preg.meta.totals.tax} | ${texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | ')}`);
  fits(`Purchase register ${at}`, width);
  if (SHOTS) shot(`purchase-register-${size}`);
  tap((await waitId('register-back', 5000)).hit);
  // Profit: the server's sales before GST for the month.
  tap((await scrollToId('report-profit')).hit);
  const prof = (await http('GET', `/reports/profit?group=item&date_from=${month}&date_to=${today}&ordering=-profit&page=1`, { token })).json;
  r = await waitFor((n) => byId('profit-sales', n) || byId('profit-empty', n) || byId('profit-empty-book', n), { timeout: 15000 });
  check(`Profit shows the server's sales before GST ${at}`, !!r.hit && (Number(prof.meta?.totals?.sale_value ?? 0) === 0 || texts(r.nodes).includes(inr(prof.meta.totals.sale_value))), `${prof.meta?.totals?.sale_value} | ${texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | ')}`);
  fits(`Profit ${at}`, width);
  if (SHOTS) shot(`profit-${size}`);
  tap((await waitId('profit-back', 5000)).hit);
  // GST summary: the server's net GST for the month, or the unregistered state.
  tap((await scrollToId('report-gstSummary')).hit);
  const gres = await http('GET', `/reports/gst-summary?date_from=${month}&date_to=${today}`, { token });
  const g = gres.json;
  const unregistered = gres.json?.error?.code === 'gst_not_registered';
  r = await waitFor((n) => byId('gst-net', n) || byId('gst-unregistered', n) || byId('gst-empty', n), { timeout: 15000 });
  const netShown = unregistered ? !!byId('gst-unregistered', r.nodes) : texts(r.nodes).some((x) => x === inr(String(g.data?.gstr3b?.net_payable?.total ?? '0').replace(/^-/, '')));
  check(`GST summary matches the server (${unregistered ? 'not registered' : 'registered'}) ${at}`, !!r.hit && netShown, `${g.data?.gstr3b?.net_payable?.total} | ${texts(r.nodes ?? []).filter((x) => x.startsWith('₹')).join(' | ')}`);
  fits(`GST summary ${at}`, width);
  if (SHOTS) shot(`gst-${size}`);
  tap((await waitId('gst-back', 5000)).hit);
  tap((await waitId('reports-back', 5000)).hit);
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
finish('mobile shop menu');
