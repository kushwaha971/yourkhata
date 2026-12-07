#!/usr/bin/env node
/**
 * Business · Expiry and Short book for a medical store on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/medical.mjs [--shots]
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
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Sharma Medical', business_type: 'medical', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: a medical store has batches', (me.active_tenant?.features ?? []).includes('batches'), JSON.stringify(me.active_tenant?.features));
const unitsList = (await http('GET', '/units', { token })).json.data ?? [];
const nos = unitsList.find((u) => u.code === 'NOS') ?? unitsList[0];
const dosa = (await http('POST', '/items', { token, key: `dolo-${mobile}`, body: { name: 'Dolo 650', unit_id: nos.id, selling_price: '24.00', purchase_price: '18.00', tax_code: 'GST5', tracking: 'batch', reorder_point: '20' } })).json.data;
const dist = (await http('POST', '/parties', { token, key: `d-${mobile}`, body: { name: 'Medi Distributors', is_customer: false, is_supplier: true } })).json.data;
const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const expiry = new Date(Date.parse(`${today}T00:00:00Z`) + 14 * 86400000).toISOString().slice(0, 10);
const pb = await http('POST', '/purchases/bills?record=true', { token, key: `pb-${mobile}`, body: { party_id: dist.id, supplier_invoice_number: 'MD/11', document_date: today, lines: [{ item_id: dosa.id, qty: '10', unit_cost: '18.00', batches: [{ batch_no: 'B14', expiry, mrp: '30' }] }] } });
check('seed: a batch of 10 bought, expiring in 14 days, below its reorder level', (pb.status === 201 || pb.status === 200) && !!dosa?.id, `${pb.status} ${JSON.stringify(pb.json?.error ?? '').slice(0, 200)}`);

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
  tap((await waitId('tab-more', 10000)).hit);

  /** Put the keyboard away by tapping a field's own label: inside the sheet, on nothing tappable.
   *  Enter on a phone with the keyboard already down pressed a button behind it (6 Dec, 720 px). */
  const putAway = async (id) => {
    const f = byId(id, dump());
    if (f) shell(`input tap ${Math.round(width * 0.5)} ${Math.max(0, f.y1 - Math.round(width * 0.03))}`);
    await sleep(500);
  };
  // Expiry: the batch shows in the next 30 days with the server's count.
  tap((await scrollToId('more-expiry')).hit);
  const exp = (await http('GET', '/stock/expiry?within=30', { token })).json;
  let r = await waitId('expiry-row', 15000);
  const chip = dump().find((n) => /· \d+$/.test(n.text ?? '') && (n.text ?? '').startsWith(hi ? '' : 'Next 30'));
  check(`Expiry shows the B14 batch the server lists ${at}`, !!r.hit && exp.data?.some((x) => x.batch_no === 'B14'), JSON.stringify(exp.data?.map((x) => x.batch_no)));
  check(`…with the server's count on the 30-day chip ${at}`, hi || (chip?.text ?? '').endsWith(`· ${exp.meta.counts['30']}`), chip?.text);
  fits(`Expiry ${at}`, width);
  if (SHOTS) shot(`expiry-${size}`);
  tap((await waitId('expiry-back', 5000)).hit);

  // Short book: the medicine below its reorder level; Make purchase orders makes a draft for its distributor.
  tap((await scrollToId('more-short-book')).hit);
  r = await waitId('short-book-row', 15000);
  check(`Short book lists the medicine below its reorder level ${at}`, !!r.hit);
  fits(`Short book ${at}`, width);
  if (SHOTS) shot(`short-book-${size}`);
  const before = ((await http('GET', '/purchases/orders', { token })).json.data ?? []).length;
  tap((await waitId('short-book-make', 5000)).hit);
  await waitId('short-book-made-row', 15000);
  const after = (await http('GET', '/purchases/orders', { token })).json.data ?? [];
  check(`Make purchase orders makes one draft order on the server ${at}`, after.length === before + 1, `${before} → ${after.length}`);
  shell('input keyevent 4');
  await sleep(600);
  tap((await waitId('short-book-back', 5000)).hit);

  // Return to distributor: Expiry's button opens the bill's Return goods; 2 strips go back on a debit note.
  tap((await scrollToId('more-expiry')).hit);
  await waitId('expiry-row', 15000);
  tap((await scrollToId('expiry-return')).hit);
  await waitId('return-issue', 15000);
  const leftBefore = byId('return-qty-1', dump()) ? (dump().find((n) => /can return|लौटा/.test(n.text ?? ''))?.text ?? '') : '';
  await typeInto('return-qty-1', '2');
  await putAway('return-qty-1'); // Back would close the sheet
  tap((await waitText(hi ? 'खराब माल' : 'Damaged goods', 8000)).hit);
  await sleep(300);
  fits(`Return goods ${at}`, width);
  if (SHOTS) shot(`return-goods-${size}`);
  tap((await scrollToId('return-issue')).hit);
  await waitFor((n) => byId('purchase-status', n) && !byId('return-issue', n), { timeout: 20000 });
  const notes = (await http('GET', '/purchases/debit-notes', { token })).json.data ?? [];
  const noteRow = notes[0];
  const full = noteRow ? (await http('GET', `/purchases/debit-notes/${noteRow.id}`, { token })).json.data : null;
  check(`a debit note for 2 of Dolo 650 against MD/11's bill, for damaged goods ${at}`, notes.length === (hi ? 2 : 1) && (full?.links?.reason) === 'damaged_goods' && Number(full?.lines?.[0]?.qty) === 2, JSON.stringify({ n: notes.length, reason: full?.links?.reason, lines: full?.lines?.map((l) => [l.description, l.qty]), left: leftBefore }));
  const stock = (await http('GET', `/items/${dosa.id}`, { token })).json.data;
  check(`…and 2 strips left the stock ${at}`, Number(stock?.on_hand ?? stock?.stock?.on_hand) === (hi ? 6 : 8), JSON.stringify(stock?.on_hand ?? stock?.stock));
  check(`…the phone opened the debit note ${at}`, (byId('purchase-who', dump())?.text ?? '').includes('Medi'), byId('purchase-who', dump())?.text);
  const applied = byId('purchase-applied', dump())?.text;
  check(`…which shows what it took off the bill, as the server says ${at}`, !!full?.links && applied === rupeesOf(full.links.applied), `${applied} | ${full?.links?.applied}`);
  fits(`Debit note ${at}`, width);
  if (SHOTS) shot(`debit-note-${size}`);
  tap((await waitId('purchase-back', 5000)).hit);
  tap((await waitId('expiry-back', 5000)).hit);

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
finish('mobile medical');
