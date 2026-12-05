#!/usr/bin/env node
/**
 * Business · Items on a real emulator against the real local API. A hardware
 * shop with two items (one running low) opens Items: the count and the stock
 * value on screen are the server's `meta.totals`; the Low tab is asserted on
 * the NETWORK; an item shows the server's on-hand; "Set to" a counted figure
 * posts an adjustment and the SERVER's on-hand is read back; a new item is
 * added on the phone with opening stock and read back from the server. Both
 * sizes, the small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/items.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog,
  otpFor, overflow, requestsSince, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
  scrollToId,
  hideKeyboard,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const item = async (name, qty, reorder, k) =>
  (await http('POST', '/items', { token, key: `${k}-${mobile}`, body: { name, unit_id: bag.id, selling_price: '395.00', purchase_price: '300.00', tax_code: 'GST18', reorder_point: reorder, opening_stock: { qty, unit_cost: '300.00' } } })).json.data;
const cement = await item('Ambuja Cement 50 kg', '40', '10', 'i1');
await item('Steel Rods 8 mm', '3', '10', 'i2');
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const list = async (extra = '') => (await http('GET', `/items?status=active${extra}`, { token })).json;
const one = async (id) => (await http('GET', `/items/${id}`, { token })).json.data;
check('seed: two items, one low', (await list()).meta?.counts?.low === 1, JSON.stringify((await list()).meta));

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
const qty = (s) => String(Number(Number(s).toFixed(3)));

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
  tap((await waitId('tab-items', 10000)).hit);
  const meta = (await list()).meta;
  let r = await waitText(rupees(meta.totals.stock_value), 15000);
  check(`Items opens on the phone with the server's stock value ${at}`, !!r.hit && !!byId('screen-items', r.nodes), texts(r.nodes ?? dump()).join(' | ').slice(0, 300));
  check(`…and its item count ${at}`, texts(r.nodes).includes(String(meta.totals.items)), texts(r.nodes).join(' | ').slice(0, 300));
  check(`…and both items listed ${at}`, texts(r.nodes).includes('Ambuja Cement 50 kg') && texts(r.nodes).includes('Steel Rods 8 mm'));
  check(`the list asked the server for active items ${at}`, requestsSince().some((q) => q.path.startsWith('/api/v1/items?') || q.path.includes('/items?')));
  fits(`Items ${at}`, width);
  if (SHOTS) shot(`items-${size}`);

  markLog();
  tap(byId('items-tabs-low', dump()));
  r = await waitFor((n) => !texts(n).includes('Ambuja Cement 50 kg') && texts(n).includes('Steel Rods 8 mm'), { timeout: 10000 });
  check(`the Low tab asks the server for stock=low and shows only the low item ${at}`, !!r.hit && requestsSince().some((q) => q.path.includes('stock=low')), texts(r.nodes ?? dump()).join(' | ').slice(0, 200));
  tap(byId('items-tabs-all', dump()));
  tap((await waitText('Ambuja Cement 50 kg', 10000)).hit);

  let server = await one(cement.id);
  r = await waitId('item-onhand', 10000);
  check(`an item shows the server's on-hand ${at}`, !!r.hit && (r.hit.text ?? '').startsWith(qty(server.on_hand)), `${server.on_hand} | ${r.hit?.text}`);
  fits(`an item ${at}`, width);
  if (SHOTS) shot(`item-${size}`);

  // Counted two fewer than the book says.
  const counted = Number(server.on_hand) - 2;
  tap(byId('item-adjust', dump()));
  await waitId('screen-stock-adjust', 8000);
  tap(byId('adjust-mode-to', dump()));
  tap(byId('adjust-qty', dump()));
  type(String(counted));
  hideKeyboard();
  await sleep(400);
  check(`the mode is still on screen and After reads the count ${at}`, !!byId('adjust-mode-to', dump()) && (byId('adjust-after', dump())?.text ?? '').includes(`${counted} `), byId('adjust-after', dump())?.text);
  tap(byId('adjust-reason', dump()));
  tap((await waitId('adjust-reason-count', 5000)).hit);
  await sleep(400);
  fits(`Adjust stock ${at}`, width);
  if (SHOTS) shot(`adjust-${size}`);
  tap(byId('adjust-post', dump()));
  await waitId('screen-item', 15000);
  await sleep(1500);
  server = await one(cement.id);
  check(`Set to ${counted}: the server now has ${counted} on hand ${at}`, Number(server.on_hand) === counted, server.on_hand);
  check(`…with a stock-removed movement ${at}`, server.movements_recent?.[0]?.movement_type === 'adjust_out', server.movements_recent?.[0]?.movement_type);
  r = await waitFor((n) => (byId('item-onhand', n)?.text ?? '').startsWith(String(counted)), { timeout: 10000 });
  check(`…and the phone shows it ${at}`, !!r.hit);
  tap(byId('item-back', dump()));

  // A new item, with opening stock.
  const name = hi ? 'Asian Paints Hi' : 'Asian Paints En';
  tap((await waitId('items-add', 10000)).hit);
  await waitId('screen-item-form', 8000);
  // Each field is brought on screen, typed into, and the keyboard put away first.
  const field = async (id) => {
    for (let i = 0; i < 8 && !(byId(id, dump())?.y2 < screenSize().h * 0.8); i += 1) {
      // In the left gutter: a swipe that starts on a select presses it (this run opened the GST sheet, 5 Dec).
      shell(`input swipe ${Math.round(width * 0.02)} ${Math.round(screenSize().h * 0.7)} ${Math.round(width * 0.02)} ${Math.round(screenSize().h * 0.4)} 300`);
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
  await fill('item-form-name', name);
  await fill('item-form-selling', '450');
  tap(await settled('item-form-tax'));
  tap((await scrollToId('item-form-tax-GST18')).hit); // below the sheet's fold on a 720 px phone
  await sleep(400);
  await fill('item-form-opening', '12');
  fits(`New item ${at}`, width);
  if (SHOTS) shot(`item-form-${size}`);
  tap(byId('item-form-save', dump()));
  r = await waitId('item-onhand', 15000);
  const added = (await list(`&q=${encodeURIComponent(name)}`)).data?.[0];
  check(`the server has the new item, ₹450, GST18, 12 on hand ${at}`, !!added && added.selling_price === '450.00' && added.tax_code === 'GST18' && Number(added.on_hand) === 12, JSON.stringify(added && { p: added.selling_price, t: added.tax_code, q: added.on_hand }));
  check(`…and the phone opened it ${at}`, !!r.hit && (r.hit.text ?? '').startsWith('12'), r.hit?.text);

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('item-back', 8000)).hit);
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile items');
