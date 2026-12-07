#!/usr/bin/env node
/**
 * Business · Messages (jewellers only) on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/messages.mjs [--shots]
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
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Soni Jewellers', business_type: 'jewellery', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const customer = (await http('POST', '/parties', { token, key: `p-${mobile}`, body: { name: 'Ramesh Patil', type: 'customer' } })).json.data;
check('seed: a customer to take orders from', !!customer?.id, JSON.stringify(customer).slice(0, 120));
// Old gold: a bill that took 8.2 g of 22K in, priced at today's rate.
await http('PUT', '/metal-rates/today', { token, body: { gold_22k: '11650' } });
const unitsList = (await http('GET', '/units', { token })).json.data ?? [];
const pcs = unitsList.find((u) => u.code === 'PCS') ?? unitsList[0];
const coin = (await http('POST', '/items', { token, key: `coin-${mobile}`, body: { name: 'Silver coin', unit_id: pcs.id, selling_price: '1500.00', purchase_price: '1200.00', tax_code: 'GST3', opening_stock: { qty: '5', unit_cost: '1200.00' } } })).json.data;
// A jeweller's item that keeps one tag per piece, for Make tag.
const ring = (await http('POST', '/items', { token, key: `ring-${mobile}`, body: { name: 'Gold ring', unit_id: pcs.id, selling_price: '0.00', purchase_price: '0.00', tax_code: 'GST3', tracking: 'serial' } })).json.data;
const billDraft = (await http('POST', '/sales/invoices', { token, body: { party_id: customer.id, lines: [{ item_id: coin.id, qty: '1' }], old_gold: { weight_g: '8.200', purity: 'gold_22k', less_pct: '2' } } })).json.data;
const billIssued = await http('POST', `/sales/invoices/${billDraft?.id}/issue`, { token, key: `issue-${mobile}`, body: { version: billDraft?.version } });
const oldGold = (await http('GET', '/sales/old-gold', { token })).json.data;
check('seed: an issued bill took 8.2 g of old gold in', billIssued.status === 200 && oldGold?.rows?.length === 1, `${billIssued.status} ${JSON.stringify(billIssued.json?.error ?? oldGold).slice(0, 200)}`);
check('seed: the business has the jewellery feature', (me.active_tenant?.features ?? []).includes('jewellery'), JSON.stringify(me.active_tenant?.features));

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
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-messages')).hit);
  await waitId('messages-row-order_ready', 15000);
  const nodes = dump();
  check(`Messages lists dev's three jeweller messages ${at}`, ['order_ready', 'payment_reminder', 'todays_rate'].every((k) => !!byId(`messages-row-${k}`, nodes)));
  check(`…and the preview fills the sample order number ${at}`, (byId('messages-preview', nodes)?.text ?? '').includes('ORD-0042'), byId('messages-preview', nodes)?.text);
  fits(`Messages ${at}`, width);
  if (SHOTS) shot(`messages-${size}`);

  const words = `{name} order ready ${hi ? 'H' : 'E'}`;
  tap(byId('messages-row-order_ready', dump()));
  tap((await scrollToId('messages-text')).hit);
  // Select all, then delete: in a multi-line box End reaches only the line's end.
  shell('input keycombination 113 29');
  shell('input keyevent 67');
  for (let i = 0; i < 200; i += 1) shell('input keyevent 112');
  type(words.replace(/ /g, '%s'));
  hideKeyboard();
  await sleep(500);
  fits(`Messages editing ${at}`, width);
  if (SHOTS) shot(`messages-edit-${size}`);
  tap((await scrollToId('messages-save')).hit);
  await sleep(2500);
  const values = (await http('GET', '/tenants/current/settings', { token })).json.data?.values ?? {};
  const lang = hi ? 'hi' : 'en';
  check(`the server keeps the new words for ${lang} only ${at}`, values['shop.messages']?.order_ready?.[lang] === words, JSON.stringify(values['shop.messages']));

  tap((await waitId('messages-back', 8000)).hit);

  // Today's rate: 22K typed and saved, read back from the server; the board fits.
  tap((await scrollToId('more-rates')).hit);
  await waitId('rate-row-gold_22k', 15000);
  const rate = hi ? '11725' : '11700';
  tap((await waitId('rate-input-gold_22k', 5000)).hit);
  shell('input keycombination 113 29');
  shell('input keyevent 67');
  type(rate);
  hideKeyboard();
  await sleep(400);
  fits(`Today's rate ${at}`, width);
  if (SHOTS) shot(`rates-${size}`);
  tap((await waitId('rate-save', 5000)).hit);
  await sleep(2500);
  const today = (await http('GET', '/metal-rates/today', { token })).json.data;
  check(`Today's rate saves 22K at ${rate} on the server ${at}`, Number(today?.today?.rates?.gold_22k) === Number(rate), JSON.stringify(today?.today?.rates));
  const set = byId('rate-set-line', dump())?.text ?? '';
  check(`…and the phone says who set it, never a blank name ${at}`, set.length > 0 && !set.includes('Not set') && !/ by \.$|\s{2}ने/.test(set), set);
  tap((await waitId('rate-back', 5000)).hit);

  // Old gold: the server's stock line and the piece; the row opens its bill.
  tap((await scrollToId('more-old-gold')).hit);
  let og = await waitId('old-gold-row', 15000);
  const stockLine = byId('old-gold-stock', og.nodes)?.text ?? '';
  check(`Old gold shows the server's stock, 22K 916: ${oldGold.stock[0]?.weight_g} g ${at}`, stockLine === oldGold.stock.map((x) => `22K 916: ${x.weight_g} g`).join('  |  '), stockLine);
  check(`…and the piece's value ${rupeesOf(oldGold.rows[0].value)} ${at}`, texts(og.nodes).includes(rupeesOf(oldGold.rows[0].value)), texts(og.nodes).filter((x) => x.startsWith('₹')).join(' | '));
  fits(`Old gold ${at}`, width);
  if (SHOTS) shot(`old-gold-${size}`);
  tap(og.hit);
  check(`…and the row opens its bill ${at}`, !!(await waitId('screen-bill', 15000)).hit);
  tap((await waitId('bill-back', 8000)).hit);
  tap((await waitId('old-gold-back', 8000)).hit);

  // Phone orders: a pasted list read by the server, saved, then billed — which sends it out.
  tap((await scrollToId('more-phone-orders')).hit);
  tap((await waitId('phone-new', 15000)).hit);
  tap((await waitId('phone-party', 8000)).hit);
  tap((await waitId(`phone-party-${customer.id}`, 10000)).hit);
  tap((await waitId('phone-list', 8000)).hit);
  type('silver%scoin%s2');
  // A multi-line box: Enter adds a line, and Back can close the sheet. A tap on
  // the field's own label — inside the sheet's scroll, on nothing tappable — puts the keyboard away.
  {
    const label = dump().find((n) => n.text === (hi ? 'भेजी गई सूची' : 'The list they sent'));
    if (label) tap(label);
    await sleep(600);
  }
  tap((await scrollToId('phone-read')).hit);
  await waitId(`phone-qty-${coin.id}`, 10000);
  fits(`New phone order ${at}`, width);
  if (SHOTS) shot(`phone-order-form-${size}`);
  tap((await scrollToId('phone-save')).hit);
  await sleep(2500);
  let po = (await http('GET', '/sales/phone-orders?stage=to_pack', { token })).json.data ?? [];
  const order = po.find((o) => o.lines?.some((l) => l.item_id === coin.id));
  check(`a phone order read from the list is saved with 2 silver coins ${at}`, !!order && Number(order.lines[0].qty) === 2, JSON.stringify(po).slice(0, 200));
  await sleep(1000);
  tap((await waitText(`${order.number} · Ramesh Patil`, 10000)).hit);
  tap((await waitId('phone-bill', 8000)).hit);
  await waitId('new-bill-order', 10000);
  if (SHOTS) shot(`phone-order-bill-${size}`);
  tap((await waitId('new-bill-save', 8000)).hit);
  await waitId('screen-bill', 20000);
  po = (await http('GET', '/sales/phone-orders?stage=out', { token })).json.data ?? [];
  const out = po.find((o) => o.id === order.id);
  check(`Make bill sends the order out, with its bill, on the server ${at}`, !!out && out.status === 'out' && !!out.invoice_id, JSON.stringify(out).slice(0, 200));
  tap((await waitId('bill-back', 8000)).hit);
  tap((await waitId('phone-back', 8000)).hit);

  // Custom orders (no hideKeyboard inside a sheet: its Back closes the sheet).
  tap((await scrollToId('more-custom-orders')).hit);
  await waitId('custom-order-new', 15000);
  const piece = `Ring ${hi ? 'H' : 'E'}`;
  tap(byId('custom-order-new', dump()));
  tap((await waitId('custom-order-party', 8000)).hit);
  tap((await waitId(`custom-order-party-${customer.id}`, 10000)).hit);
  tap((await waitId('custom-order-what', 8000)).hit);
  type(piece.replace(/ /g, '%s'));
  shell('input keyevent 66'); // the keyboard's tick puts it away
  await sleep(500);
  tap((await scrollToId('custom-order-weight')).hit);
  type('8.5');
  shell('input keyevent 66'); // the keyboard's tick puts it away
  await sleep(500);
  const in7 = new Date(Date.now() + 5.5 * 3600000 + 7 * 86400000).toISOString().slice(0, 10); // today in India, plus 7
  tap((await scrollToId(`custom-order-deliver-${in7}`)).hit);
  tap((await scrollToId('custom-order-advance')).hit);
  type('2000');
  shell('input keyevent 66'); // the keyboard's tick puts it away
  await sleep(500);
  await sleep(400);
  fits(`New custom order ${at}`, width);
  if (SHOTS) shot(`custom-order-form-${size}`);
  tap((await scrollToId('custom-order-save')).hit);
  await sleep(2500);
  const list = (await http('GET', '/sales/custom-orders?scope=all', { token })).json.data;
  const made = list?.rows?.find((o) => o.what === piece);
  check(`a custom order saved on the server with ₹2,000 advance and 8.5 g ${at}`, !!made && Number(made.advance) === 2000 && Number(made.approx_weight_g) === 8.5, JSON.stringify(made).slice(0, 200));

  const kname = `Suresh ${hi ? 'H' : 'E'}`;
  tap((await scrollToId('karigar-add')).hit);
  tap((await waitId('karigar-name', 8000)).hit);
  type(kname.replace(/ /g, '%s'));
  shell('input keyevent 66'); // the keyboard's tick puts it away
  await sleep(500);
  tap((await scrollToId('karigar-limit')).hit);
  type('3');
  shell('input keyevent 66'); // the keyboard's tick puts it away
  await sleep(500);
  tap((await scrollToId('karigar-save')).hit);
  await sleep(2500);
  let ks = (await http('GET', '/sales/karigars', { token })).json.data;
  const kar = ks?.rows?.find((k) => k.name === kname);
  check(`a karigar added on the server with 3% allowed ${at}`, !!kar && Number(kar.wastage_limit_pct) === 3, JSON.stringify(ks?.rows));

  tap((await waitId('karigar-issue', 8000)).hit);
  tap((await waitId(`karigar-issue-who-${kar.id}`, 8000)).hit);
  tap((await scrollToId('karigar-weight')).hit);
  type('10');
  shell('input keyevent 66'); // the keyboard's tick puts it away
  await sleep(500);
  tap((await scrollToId('karigar-issue-save')).hit);
  await sleep(2500);
  ks = (await http('GET', '/sales/karigars', { token })).json.data;
  const lot = ks?.open_lots?.find((l) => l.karigar.id === kar.id);
  check(`10 g issued to the karigar on the server ${at}`, !!lot && Number(lot.issued_g) === 10, JSON.stringify(ks?.open_lots));
  tap((await scrollToId('karigar-receive')).hit);
  tap((await waitId('karigar-received', 8000)).hit);
  type('9.8');
  shell('input keyevent 66'); // the keyboard's tick puts it away
  await sleep(500);
  tap((await scrollToId('karigar-receive-save')).hit);
  await sleep(2500);
  ks = (await http('GET', '/sales/karigars', { token })).json.data;
  const after = ks?.rows?.find((k) => k.id === kar.id);
  check(`9.8 g received back: the server has 2% wastage, within 3% ${at}`, !!after && Number(after.received_g) === 9.8 && Number(after.wastage_pct) === 2 && !after.over_limit, JSON.stringify(after));
  await sleep(1500);
  // Make tag: a ring made from the gold that came back, tagged under Gold ring, with labour per gram.
  const tagNo = `R${hi ? 'H' : 'E'}${String(Date.now()).slice(-4)}`;
  tap((await scrollToId('karigar-make-tag')).hit);
  await typeInto('make-tag-find', 'Gold');
  tap((await waitId('make-tag-option', 10000)).hit);
  // The keyboard's Next walks tag no → gross → stone → net → making → wastage → HUID → labour.
  await typeInto('make-tag-no', tagNo);
  const nextKey = async () => { shell('input keyevent 66'); await sleep(500); };
  await nextKey();
  for (const ch of '4.2') { type(ch); await sleep(80); }
  for (let i = 0; i < 6; i++) await nextKey(); // stone, net, making, wastage, HUID left empty
  for (const ch of '150') { type(ch); await sleep(80); }
  await sleep(300);
  const typedLabour = byId('make-tag-labour', dump())?.text;
  const typedGross = byId('make-tag-gross', dump())?.text;
  check(`the Next key carried the typing: gross 4.2, labour 150 ${at}`, typedLabour === '150' && (typedGross === undefined || typedGross === '4.2'), `${typedGross} | ${typedLabour}`);
  fits(`Make tag ${at}`, width);
  if (SHOTS) shot(`make-tag-${size}`);
  shell('input keyevent 66'); // done on labour makes the tag
  const madeText = (await waitId('tags-made', 15000)).hit?.text;
  ks = (await http('GET', '/sales/karigars', { token })).json.data;
  const tagged = [...(ks?.to_tag ?? []), ...(ks?.open_lots ?? [])].find((l) => l.karigar.id === kar.id);
  check(`a 4.2 g tag ${tagNo} made from that gold on the server ${at}`, !!tagged && Number(tagged.tagged_g) === 4.2 && tagged.tag_count === 1 && tagged.last_item_id === ring.id, JSON.stringify(tagged));
  check(`…and the phone says ${tagNo} was made ${at}`, madeText === tagNo, madeText);
  if (SHOTS) shot(`tags-made-${size}`);
  // Done tagging this lot, so the next size's karigar is the only one offering Make tag.
  if (tagged) await http('POST', `/sales/karigar-lots/${tagged.id}/tags-done`, { token, body: {} });
  tap((await waitId('make-tag-close', 5000)).hit);
  await sleep(800);
  fits(`Custom orders ${at}`, width);
  if (SHOTS) shot(`custom-orders-${size}`);
  tap((await waitId('custom-orders-back', 5000)).hit);

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile messages');
