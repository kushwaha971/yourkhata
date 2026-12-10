#!/usr/bin/env node
/**
 * Parts that fit (dev's /sales/vehicles/parts, G8), against the live API: an
 * auto-parts shop with a part that fits "Splendor, Passion Pro" and one that
 * does not. From a vehicle whose model is Splendor the screen opens with the
 * model typed; the request carries `fits=Splendor`; only the fitting part
 * shows, with the server's part number, rack, price and stock. Both sizes.
 *
 *   node e2e/parts-fit.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog, otpFor, overflow,
  requestsSince, reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Sai Auto Parts', business_type: 'auto_parts', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const units = (await http('GET', '/units', { token })).json.data ?? [];
const nos = units.find((u) => u.code === 'NOS') ?? units[0];
const shoe = (await http('POST', '/items', { token, key: `i1-${mobile}`, body: { name: 'Brake shoe', unit_id: nos.id, selling_price: '650.00', purchase_price: '400.00', tax_code: 'GST18', part_numbers: ['06430-KTE-305'], rack: 'B-4', fits_vehicle: 'Splendor, Passion Pro', opening_stock: { qty: '4', unit_cost: '400.00', as_of: today } } })).json.data;
await http('POST', '/items', { token, key: `i2-${mobile}`, body: { name: 'Clutch plate Pulsar', unit_id: nos.id, selling_price: '900.00', purchase_price: '600.00', tax_code: 'GST18', fits_vehicle: 'Pulsar 150' } });
// A bill with the vehicle on it makes the vehicle (dev's Vehicles reads bills).
const draft = (await http('POST', '/sales/invoices', { token, key: `d-${mobile}`, body: { document_date: today, lines: [{ item_id: shoe?.id, qty: '1' }], vehicle_number: 'MH12AB1234', vehicle_model: 'Splendor' } })).json.data;
await http('POST', `/sales/invoices/${draft?.id}/issue`, { token, key: `s-${mobile}`, body: { version: draft?.version, payment: { payment_date: today, mode_breakup: [{ mode: 'cash', amount: draft?.grand_total }] } } });
const server = (await http('GET', '/items?fits=Splendor&page_size=100&ordering=name', { token })).json.data ?? [];
check('seed: the server finds only the brake shoe for Splendor', server.length === 1 && server[0].name === 'Brake shoe', JSON.stringify(server.map((x) => x.name)));
const vehicles = (await http('GET', '/sales/vehicles', { token })).json.data?.vehicles ?? [];
check('seed: the vehicle exists with its model', vehicles.some((v) => v.number === 'MH12AB1234' && v.model === 'Splendor'), JSON.stringify(vehicles).slice(0, 200));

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

for (const size of ['1080x2400', '720x1280']) {
  shell(`wm size ${size}`);
  shell(size === '720x1280' ? 'wm density 320' : 'wm density reset');
  await signIn();
  const { w } = screenSize();
  tap((await waitId('tab-more', 10000)).hit);
  tap((await waitId('more-vehicles', 10000)).hit);
  tap((await waitId('vehicle-row', 15000)).hit);
  markLog();
  tap((await waitId('vehicle-parts', 15000)).hit);
  const r = await waitId('fits-parts', 15000);
  check(`${size}: opens from the vehicle with what fits`, !!r.hit);
  check(`${size}: the request asked for fits=Splendor`, requestsSince().some((q) => q.path.startsWith('/api/v1/items?') && /fits=Splendor/.test(q.path) && q.status === 200), JSON.stringify(requestsSince().slice(-3)));
  const t0 = texts(dump());
  check(`${size}: Splendor is typed in`, t0.includes('Splendor'));
  check(`${size}: only the brake shoe, with its number and rack`, t0.includes('Brake shoe') && !t0.includes('Clutch plate Pulsar') && t0.includes('06430-KTE-305 · Rack B-4'), t0.join(' | ').slice(0, 300));
  check(`${size}: price and stock are the server's`, t0.some((x) => x.includes('₹650')) && t0.some((x) => /^\d+ (in stock|left)$/.test(x) && x.startsWith(String(Math.round(Number(server[0]?.on_hand))))), t0.join(' | ').slice(0, 300));
  check(`${size}: nothing off the screen`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  shot(`parts-fit-${size}`);
}
shell('wm size reset');
shell('wm density reset');

const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('parts fit');
