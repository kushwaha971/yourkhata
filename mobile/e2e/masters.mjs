#!/usr/bin/env node
/**
 * Categories & units (dev's /items/masters, INV-04), against the live API.
 * Seeds a category with a child and an item in it, then on the phone: opens it
 * from the Items header, reads each figure back from GET /categories, finds a
 * child under its parent, adds a category it could not find and a unit of the
 * shop's own, refuses a taken code, and reads both new rows back from the
 * server. English on a large phone, Hindi on a small one; nothing may run off
 * the screen and no word may be cut.
 *
 *   node e2e/masters.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, hideKeyboard, http, jsErrors, launch, markLog, otpFor, overflow,
  reset, screenSize, scrollToId, shell, shot, sleep, tap, texts, type, typeInto, waitFor, waitId, waitText,
} from './lib.mjs';

const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const cement = (await http('POST', '/categories', { token, body: { name: 'Cement', parent_id: null } })).json.data;
const white = (await http('POST', '/categories', { token, body: { name: 'White cement', parent_id: cement?.id } })).json.data;
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Ambuja Cement 50 kg', unit_id: bag.id, category_id: cement?.id, selling_price: '395.00', purchase_price: '300.00', tax_code: 'GST18', opening_stock: { qty: '10', unit_cost: '300.00', as_of: today } } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: Cement with White cement inside', !!cement?.id && !!white?.id);

const server = async () => (await http('GET', '/categories', { token })).json.data ?? [];
const inr = (v) => `₹${Math.round(Number(v)).toLocaleString('en-IN')}`;

let lastCodeAt = 0;
const signIn = async () => {
  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  markLog();
  tap(byId('login-send', dump()));
  lastCodeAt = Date.now();
  await waitText('Enter the code', 15000);
  tap(byId('login-code', dump()));
  type(await otpFor(mobile));
  return waitId('screen-business-home', 30000);
};

/** Every text node fits its own box: a cut Devanagari word is narrower than its text. */
const cut = (nodes) => nodes.filter((n) => n.text && n.x2 - n.x1 < 8 && n.text.length > 1);

for (const [size, hi] of [['1080x2400', false], ['720x1280', true]]) {
  shell(`wm size ${size}`);
  shell(hi ? 'wm density 320' : 'wm density reset');
  await http('PATCH', '/auth/me', { token, body: { locale: hi ? 'hi' : 'en' } });
  await signIn();
  const { w } = screenSize();
  tap((await waitId('tab-items', 10000)).hit);
  tap((await waitId('items-masters', 10000)).hit);
  const r = await waitId('category-list', 15000);
  check(`${size}: the masters screen opens from Items`, !!r.hit);
  const cats = await server();
  const c = cats.find((x) => x.name === 'Cement');
  const t0 = texts(dump());
  check(`${size}: Cement's count and value are the server's`, t0.some((x) => x.includes(inr(c?.stock_value ?? 0)) && x.includes(String(c?.item_count))), `${JSON.stringify(c).slice(0, 120)} | ${t0.join(' | ').slice(0, 300)}`);
  check(`${size}: usual GST 18%, the server's`, t0.includes(c?.tax_code === 'GST18' ? '18%' : 'x'), String(c?.tax_code));
  check(`${size}: the child shows`, t0.includes('White cement'));
  check(`${size}: nothing off the screen`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  check(`${size}: no word cut`, cut(dump()).length === 0, cut(dump()).map((n) => n.text).join(','));
  shot(`masters-categories-${size}${hi ? '-hi' : ''}`);

  // Find → add: a name that is not there becomes the new category.
  const name = hi ? 'Pipes' : 'Tiles';
  await typeInto('masters-category-search', name);
  hideKeyboard();
  await sleep(400);
  tap((await waitId('masters-add-named', 8000)).hit);
  await waitId('master-save', 8000);
  tap((await scrollToId('master-save', 8000)).hit);
  let added = false;
  for (let i = 0; i < 20 && !added; i++) {
    await sleep(500);
    added = (await server()).some((x) => x.name === name && x.parent_id == null);
  }
  check(`${size}: the new category reached the server, top level`, added);
  await sleep(1500);
  check(`${size}: and shows in the list`, texts(dump()).includes(name));

  // Units: standard locked, the shop's own added; a taken code refused.
  hideKeyboard();
  await sleep(400);
  tap((await waitText('Units', 8000)).hit);
  await waitId('unit-list-standard', 8000);
  shot(`masters-units-${size}${hi ? '-hi' : ''}`);
  check(`${size}: units: nothing off the screen`, overflow(dump(), w).length === 0);
  hideKeyboard();
  await sleep(500);
  tap((await waitId('masters-add-unit', 8000)).hit);
  await waitId('master-unit-code', 8000);
  await typeInto('master-unit-code', 'BAG');
  shell('input keyevent 66'); // Next: on to the name, as a merchant would
  await sleep(500);
  type('Sack');
  shell('input keyevent 66'); // Done: adds
  const taken = await waitFor((n) => byId('master-save', n) && texts(n).some((x) => /Already exists|पहले से/.test(x)), { timeout: 6000 });
  check(`${size}: a taken code is refused before any request`, !!taken.hit, texts(dump()).slice(0, 12).join(' | '));
  const code = hi ? 'PATTI' : 'BUNDLE';
  tap((await waitId('master-unit-code', 5000)).hit);
  await sleep(500);
  shell('input keyevent 123'); // to the end, then clear what is there
  for (let i = 0; i < 8; i++) shell('input keyevent 67');
  type(code);
  shell('input keyevent 66'); // Next
  await sleep(500);
  shell('input keyevent 66'); // Done: adds
  await sleep(2500);
  const mine = ((await http('GET', '/units', { token })).json.data ?? []).find((u) => u.code === code);
  check(`${size}: the unit ${code} reached the server, not standard`, !!mine && mine.is_system === false && mine.name === 'Sack', JSON.stringify(mine));
  // Your units come after ~40 standard ones (dev's order): find it, as a merchant would.
  await typeInto('masters-unit-search', code);
  hideKeyboard();
  const own = await waitId('unit-list-own', 8000);
  check(`${size}: and shows under your units`, !!own.hit && texts(dump()).includes(code));
  shot(`masters-own-${size}`);
}
shell('wm size reset');
shell('wm density reset');
await http('PATCH', '/auth/me', { token, body: { locale: 'en' } });

const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('masters');
