#!/usr/bin/env node
/**
 * The three screens added on 10 Dec — Categories & units, Tags and Parts that
 * fit — in Hindi on a 720 px phone, where Devanagari runs wider than English
 * and words have been cut before ("गए" drawn as "ग"). Hindi is chosen the way a
 * person chooses it (Your profile), then each screen and its add sheet is
 * measured: nothing past the screen's edge, and no text squeezed narrower than
 * a glyph. Screenshots of each go to /tmp/e2e-shots/mobile.
 *
 *   node e2e/hindi-new.mjs
 */
import {
  apiSignIn, back, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog, otpFor, overflow,
  reset, screenSize, scrollToId, shell, shot, sleep, tap, texts, type, waitId, waitText,
} from './lib.mjs';

const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Sai Auto Parts', business_type: 'auto_parts', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
await http('PATCH', '/auth/me', { token, body: { locale: 'en' } });
const cat = (await http('POST', '/categories', { token, body: { name: 'Brakes', parent_id: null } })).json.data;
await http('POST', '/categories', { token, body: { name: 'Disc brake pads', parent_id: cat?.id } });
const units = (await http('GET', '/units', { token })).json.data ?? [];
const nos = units.find((u) => u.code === 'NOS') ?? units[0];
const shoe = (await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Brake shoe', unit_id: nos.id, category_id: cat?.id, selling_price: '650.00', purchase_price: '400.00', tax_code: 'GST18', part_numbers: ['06430-KTE-305'], rack: 'B-4', fits_vehicle: 'Splendor', opening_stock: { qty: '4', unit_cost: '400.00', as_of: today } } })).json.data;
const p = (await http('POST', '/parties', { token, key: `p-${mobile}`, body: { name: 'Mehta Builders', is_customer: true, is_supplier: false } })).json.data;
await http('POST', '/parties/tags/bulk', { token, body: { party_ids: [p?.id], tag_names: ['Station Road'], mode: 'add' } });
const draft = (await http('POST', '/sales/invoices', { token, key: `d-${mobile}`, body: { document_date: today, lines: [{ item_id: shoe?.id, qty: '1' }], vehicle_number: 'MH12AB1234', vehicle_model: 'Splendor' } })).json.data;
await http('POST', `/sales/invoices/${draft?.id}/issue`, { token, key: `s-${mobile}`, body: { version: draft?.version, payment: { payment_date: today, mode_breakup: [{ mode: 'cash', amount: draft?.grand_total }] } } });

shell('wm size 720x1280');
shell('wm density 320');
reset();
clearLogcat();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(mobile.slice(3));
await sleep(61000);
markLog();
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
tap(byId('login-code', dump()));
type(await otpFor(mobile));
await waitId('screen-business-home', 30000);
tap((await waitId('greeting-person', 15000)).hit);
await waitId('screen-my-profile', 10000);
tap((await scrollToId('me-language-hi')).hit);
await waitId('screen-business-home', 15000);
check('Hindi chosen', ((await http('GET', '/auth/me', { token })).json.data?.user?.locale) === 'hi');

const { w } = screenSize();
/** A text node narrower than one glyph is a cut word, whatever its accessible name says. */
const cut = (nodes) => nodes.filter((n) => n.text && n.text.length > 1 && n.x2 - n.x1 < 14);
/** Back until the sheet holding `id` is gone (the first Back may only drop the keyboard). */
const closeSheet = async (id) => {
  for (let i = 0; i < 3 && byId(id, dump()); i++) {
    back();
    await sleep(700);
  }
};
const measure = (label, fab) => {
  const nodes = dump();
  if (fab) check(`${label}: the add button says it in full`, texts(nodes).includes(fab), texts(nodes).filter((x) => /जोड़/.test(x) || x === 'श्रेणी').join(','));
  check(`${label}: nothing off the screen`, overflow(nodes, w).length === 0, overflow(nodes, w).map((n) => n.text || n.id).join(','));
  check(`${label}: no word cut`, cut(nodes).length === 0, cut(nodes).map((n) => n.text).join(','));
  check(`${label}: it is Hindi`, texts(nodes).some((x) => /[ऀ-ॿ]/.test(x)), texts(nodes).slice(0, 6).join(' | '));
  shot(`hi-${label}`);
};

tap((await waitId('tab-items', 10000)).hit);
tap((await waitId('items-masters', 10000)).hit);
await waitId('category-list', 15000);
measure('masters-categories', 'श्रेणी जोड़ें');
tap((await waitId('masters-add-category', 8000)).hit);
await waitId('master-category-name', 8000);
measure('masters-add-category');
await closeSheet('master-category-name');
tap((await waitText('इकाइयाँ', 8000)).hit);
await waitId('unit-list-standard', 8000);
measure('masters-units', 'इकाई जोड़ें');
tap((await waitId('masters-add-unit', 8000)).hit);
await waitId('master-unit-code', 8000);
measure('masters-add-unit');
await closeSheet('master-unit-code');
back();
await sleep(800);

tap((await waitId('tab-parties', 10000)).hit);
tap((await waitId('parties-tags', 10000)).hit);
await waitId('tags-list', 15000);
measure('tags');
tap((await waitId('tag-more', 8000)).hit);
await waitId('tag-rename', 6000);
measure('tags-menu');
tap((await waitId('tag-delete', 6000)).hit);
await waitId('tag-delete-body', 6000);
await sleep(1500);
measure('tags-delete');
await closeSheet('tag-delete-body');
tap((await waitId('tags-new', 8000)).hit);
await waitId('tag-name', 6000);
measure('tags-new');
await closeSheet('tag-name');
back();
await sleep(800);

tap((await waitId('tab-more', 10000)).hit);
tap((await scrollToId('more-vehicles')).hit);
tap((await waitId('vehicle-row', 15000)).hit);
tap((await waitId('vehicle-parts', 15000)).hit);
await waitId('fits-parts', 15000);
measure('parts-fit');

shell('wm size reset');
shell('wm density reset');
await http('PATCH', '/auth/me', { token, body: { locale: 'en' } });
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('hindi, new screens');
