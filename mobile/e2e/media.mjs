#!/usr/bin/env node
/**
 * ADR-065 on a real emulator against the real local API: scanning and photos.
 * Play services' scanner and Android's photo picker are system screens the
 * harness cannot drive, so the debug build reads the answer the harness leaves
 * in the app's files directory (YkMediaModule.e2eFile) and returns it exactly
 * as the real screen would. Everything after that is the app and the server:
 *
 *   - an electronics shop scans an IMEI on Find IMEI and the phone is found at once;
 *   - it scans a barcode on the new bill and the item comes up;
 *   - it puts a logo on its bills, and the server holds it;
 *   - it adds the signature its bills print, from Profile;
 *   - a jeweller adds a design photo to a custom order, and the server holds it.
 *
 * Both sizes, the small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/media.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, waitFor, screenSize, scrollToId, shell, shot, sleep, tap, type, waitId, waitText, PKG,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const todayIso = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

/** A business of `kind` for a new mobile, signed in through the API. */
const business = async (kind, name) => {
  const mobile = freshMobile();
  let token = await apiSignIn(mobile);
  const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name, business_type: kind, state_code: '23' } });
  const tenantId = made.json.data?.tenant?.id;
  token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
  for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
  const me = (await http('GET', '/auth/me', { token })).json.data;
  await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
  const units = (await http('GET', '/units', { token })).json.data ?? [];
  return { mobile, tenantId, token, features: me.active_tenant?.features ?? [], pcs: units.find((u) => u.code === 'PCS') ?? units[0], lastCodeAt: Date.now() };
};

const shop = await business('electronics', 'Gupta Mobiles');
check('seed: an electronics shop has Find IMEI', shop.features.includes('serials'), JSON.stringify(shop.features));
const BARCODE = `890${String(Date.now()).slice(-10)}`;
const redmi = (await http('POST', '/items', { token: shop.token, key: `redmi-${shop.mobile}`, body: { name: 'Redmi 13C', unit_id: shop.pcs.id, selling_price: '9000.00', purchase_price: '8000.00', tax_code: 'GST18', tracking: 'serial', barcode: BARCODE } })).json.data;
const xd = (await http('POST', '/parties', { token: shop.token, key: `xd-${shop.mobile}`, body: { name: 'Xiaomi Dist', is_customer: false, is_supplier: true } })).json.data;
const IMEI = `35${String(Date.now()).slice(-13)}`;
const bought = await http('POST', '/purchases/bills?record=true', { token: shop.token, key: `pb-${shop.mobile}`, body: { party_id: xd.id, supplier_invoice_number: 'XD/1', document_date: todayIso, lines: [{ item_id: redmi.id, qty: '1', unit_cost: '8000.00', serials: [IMEI] }] } });
check('seed: a Redmi with its IMEI is in stock', bought.status < 300, JSON.stringify(bought.json).slice(0, 200));

const jeweller = await business('jewellery', 'Soni Jewellers');
const meera = (await http('POST', '/parties', { token: jeweller.token, key: `meera-${jeweller.mobile}`, body: { name: 'Meera Soni', is_customer: true, is_supplier: false } })).json.data;
const order = (await http('POST', '/sales/custom-orders', { token: jeweller.token, key: `co-${jeweller.mobile}`, body: { party_id: meera.id, what: 'Bangle pair', purity: 'gold_22k', deliver_on: todayIso, advance: '0' } })).json.data;
check('seed: a custom order with no photo', !!order?.id && !order.photo_id, JSON.stringify(order).slice(0, 160));

/** What the scanner "read": left where the debug build looks for it, used once. */
const leaveScan = (code) => shell(`run-as ${PKG} sh -c 'mkdir -p files && echo ${code} > files/e2e-scan.txt'`);
/** What the picker "chose": a real image (the screen itself), which the module decodes, scales and re-encodes. */
const leavePhoto = () => {
  shell('screencap -p /data/local/tmp/yk-photo.png && chmod 644 /data/local/tmp/yk-photo.png');
  shell(`run-as ${PKG} sh -c 'mkdir -p files && cp /data/local/tmp/yk-photo.png files/e2e-photo.jpg'`);
};

const signIn = async (who) => {
  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(who.mobile.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - who.lastCodeAt)));
  tap((await waitId('login-send', 15000)).hit);
  who.lastCodeAt = Date.now();
  await waitText('Enter the code', 15000);
  const code = await otpFor(who.mobile);
  tap(byId('login-code', dump()));
  type(code);
  return waitId('screen-business-home', 30000);
};
const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};
const hindi = async () => {
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-language')).hit);
  tap((await waitId('lang-hi', 5000)).hit);
  await sleep(1500);
};
const more = async (id) => {
  tap((await waitId('tab-more', 10000)).hit);
  if (!(await waitFor((n) => byId(id, n) || byId('more-language', n), { timeout: 4000 }).catch(() => null))?.hit) tap((await waitId('tab-more', 5000)).hit);
  tap((await scrollToId(id)).hit);
};

for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;

  // ── Electronics: scan on Find IMEI and the new bill, then the logo.
  await signIn(shop);
  if (hi) await hindi();
  await more('more-find-imei');
  const scanBtn = await waitId('imei-scan', 10000).catch(() => null);
  check(`Find IMEI offers the camera scan ${at}`, !!scanBtn, scanBtn ? '' : 'no imei-scan: Play services missing on this emulator?');
  if (scanBtn) {
    leaveScan(IMEI);
    tap(scanBtn.hit);
    const found = await waitText('Redmi 13C', 10000).catch(() => null);
    check(`a scanned IMEI is looked up at once, no Find tap ${at}`, !!found && byId('imei-input', dump())?.text === IMEI, byId('imei-input', dump())?.text);
    fits(`Find IMEI after a scan ${at}`, width);
    if (SHOTS) shot(`media-imei-${size}`);
  }
  tap((await waitId('imei-back', 8000)).hit);

  tap((await waitId('tab-sales', 10000)).hit);
  await waitFor((n) => byId('sales-new', n) || byId('sales-empty', n) || byId('sales-new-first', n), { timeout: 15000 });
  let newBill = null;
  for (let i = 0; i < 4 && !newBill; i++) {
    newBill = byId('sales-new', dump()) || byId('sales-new-first', dump());
    if (!newBill) {
      const { h } = screenSize();
      shell(`input swipe ${Math.round(width / 2)} ${Math.round(h * 0.7)} ${Math.round(width / 2)} ${Math.round(h * 0.3)} 500`);
      await sleep(800);
    }
  }
  tap(newBill);
  const billScan = await waitId('new-bill-scan', 10000).catch(() => null);
  check(`the new bill offers the camera scan ${at}`, !!billScan);
  if (billScan) {
    leaveScan(BARCODE);
    tap(billScan.hit);
    await sleep(1500);
    const n = dump();
    check(`a scanned barcode fills the search and finds the item ${at}`, byId('new-bill-search', n)?.text === BARCODE && !!n.find((x) => x.text === 'Redmi 13C'), byId('new-bill-search', n)?.text);
    fits(`New bill after a scan ${at}`, width);
    if (SHOTS) shot(`media-bill-${size}`);
  }

  await signIn(shop); // a fresh start: the bill's back stack is not this check's business
  if (hi) await hindi();
  await more('more-branding');
  const before = (await http('GET', '/tenants/current/branding', { token: shop.token })).json.data;
  tap((await scrollToId('branding-logo-change')).hit);
  const lib = await waitId('branding-logo-library', 8000);
  leavePhoto();
  tap(lib.hit);
  // The picker returns at once from the debug file; give the upload its round trip.
  const shown = await waitId('branding-logo', 15000).catch(() => null);
  const after = (await http('GET', '/tenants/current/branding', { token: shop.token })).json.data;
  check(`the logo is on the server and on the screen ${at}`, !!after?.logo_url && after.logo_url !== before?.logo_url && !!shown, `${before?.logo_url} → ${after?.logo_url}`);
  fits(`Branding with a logo ${at}`, width);
  if (SHOTS) shot(`media-logo-${size}`);

  // ── The signature on Profile (PLT-07): the same branding endpoint, its own part.
  await signIn(shop);
  if (hi) await hindi();
  await more('more-profile');
  const sigBefore = (await http('GET', '/tenants/current/branding', { token: shop.token })).json.data;
  tap((await scrollToId('profile-signature-change')).hit);
  const sigLib = await waitId('profile-signature-library', 8000);
  leavePhoto();
  tap(sigLib.hit);
  await waitFor((n) => !byId('profile-signature-none', n), { timeout: 15000 }).catch(() => null);
  const sigAfter = (await http('GET', '/tenants/current/branding', { token: shop.token })).json.data;
  check(`the signature is on the server ${at}`, !!sigAfter?.signature_url && sigAfter.signature_url !== sigBefore?.signature_url, `${sigBefore?.signature_url} → ${sigAfter?.signature_url}`);
  check(`…and the phone no longer says there is none ${at}`, !byId('profile-signature-none', dump()));
  check(`…and the logo was left alone ${at}`, sigAfter?.logo_url === after?.logo_url, `${after?.logo_url} vs ${sigAfter?.logo_url}`);
  const sigBtn = byId('profile-signature-change', dump());
  const replaceWord = hi ? 'हस्ताक्षर बदलें' : 'Replace signature';
  check(`…and the button now says ${replaceWord} ${at}`, (sigBtn?.text || sigBtn?.desc || '').includes(replaceWord), JSON.stringify(sigBtn));
  fits(`Profile with a signature ${at}`, width);
  if (SHOTS) shot(`media-signature-${size}`);

  // ── Jeweller: the design photo on a custom order, added from Edit.
  await signIn(jeweller);
  if (hi) await hindi();
  await more('more-custom-orders');
  const orderNow = async () => (await http('GET', '/sales/custom-orders?scope=all', { token: jeweller.token })).json.data?.rows?.find((o) => o.id === order.id);
  const photoBefore = (await orderNow())?.photo_id ?? null;
  tap((await waitId('custom-order-edit', 10000)).hit);
  const pick = await scrollToId('custom-order-photo-library');
  leavePhoto();
  tap(pick.hit);
  await waitId('custom-order-photo-picked', 10000);
  tap((await scrollToId('custom-order-save')).hit);
  await sleep(2500);
  const saved = await orderNow();
  check(`a new design photo is on the server ${at}`, !!saved?.photo_id && saved.photo_id !== photoBefore, `${photoBefore} → ${saved?.photo_id}`);
  tap((await waitId('custom-order-edit', 10000)).hit);
  await sleep(1500);
  const view = byId('custom-order-photo-view', dump()) ?? dump().find((n) => /design photo|डिज़ाइन फ़ोटो|डिज़ाइन की फ़ोटो/.test(n.desc ?? ''));
  if (SHOTS || !view) shot(`media-order-edit-${size}`);
  check(`Edit shows the saved photo ${at}`, !!view && view.x2 - view.x1 > 20, view ? '' : dump().map((n) => n.id).filter(Boolean).join(','));
  fits(`Custom order with a photo ${at}`, width);
  if (SHOTS) shot(`media-order-${size}`);
  check(`no JS errors ${at}`, jsErrors().length === 0, jsErrors().join(' | '));
}
shell('wm size reset');
shell('wm density reset');
finish('mobile media');
