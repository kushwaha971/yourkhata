#!/usr/bin/env node
/**
 * Roles on a real emulator against the real local API. The owner adds a
 * member with the Accountant role (reads everything, writes nothing) by name and mobile (DEC-013, the website's Team
 * screen's own call); that member signs in on the phone with a code. What the
 * phone SHOWS is compared with the permission list the SERVER sent for that
 * member: an action is on screen exactly when the server says the member may
 * do it — never inferred from the role's name.
 *
 *   node e2e/roles.mjs [--shots]
 */
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor,
  reset, scrollToId, shell, shot, sleep, tap, type, waitFor, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);

const owner = freshMobile();
let token = await apiSignIn(owner);
const made = await http('POST', '/tenants', { token, key: `t-${owner}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const mehta = (await http('POST', '/parties', { token, key: `p-${owner}`, body: { name: 'Mehta Builders', is_customer: true, mobile: '+919826011223' } })).json.data;
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const cement = (await http('POST', '/items', { token, key: `i-${owner}`, body: { name: 'Cement', unit_id: bag.id, selling_price: '400.00', purchase_price: '1.00', tax_code: 'GST18', opening_stock: { qty: '100', unit_cost: '1.00', as_of: weekAgo } } })).json.data;
await http('POST', '/sales/invoices?issue=true', { token, key: `s-${owner}`, body: { party_id: mehta.id, document_date: today, lines: [{ item_id: cement.id, qty: '5' }] } });

await new Promise((r) => setTimeout(r, 1100)); // a different mobile than the owner's
const staff = freshMobile();
const added = await http('POST', '/members', { token, key: `m-${staff}`, body: { full_name: 'Raju Counter', role: 'accountant', mobile: staff } });
check('the owner adds Raju as Accountant by name and mobile', added.status === 201 || added.status === 200, JSON.stringify(added.json).slice(0, 200));

// What the server says Raju may do, read as Raju.
let staffToken = await apiSignIn(staff);
staffToken = (await http('POST', '/auth/switch-tenant', { token: staffToken, body: { tenant_id: tenantId } })).json.data?.access_token ?? staffToken;
const meStaff = (await http('GET', '/auth/me', { token: staffToken })).json.data;
const may = new Set(meStaff?.permissions ?? []);
const modules = new Set(meStaff?.active_tenant?.enabled_modules ?? []);
check('the server sent Raju a permission list', Array.isArray(meStaff?.permissions), JSON.stringify(meStaff?.permissions ?? null).slice(0, 200));
const expect = {
  remind: may.has('ledger.entry.read') && may.has('ledger.reminder.write'),
  add: may.has('parties.party.write'),
  readBills: modules.has('sales') && may.has('sales.invoice.read'),
  newBill: modules.has('sales') && may.has('sales.invoice.write'),
  got: may.has('payments.payment.write'),
  addItem: modules.has('inventory') && may.has('inventory.item.write'),
  adjust: may.has('inventory.stock.adjust'),
  readItems: modules.has('inventory') && may.has('inventory.item.read'),
};
console.log('server says Raju may:', JSON.stringify(expect));

reset();
clearLogcat();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(staff.slice(3));
await sleep(61000); // the server's sixty seconds since apiSignIn's code
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
const code = await otpFor(staff);
tap(byId('login-code', dump()));
type(code);
// Raju lands in his own Money Book; the header's ▾ switches to the shop he was added to.
let r = await waitId('home-greeting', 30000);
if (!byId('screen-business-home', dump())) {
  tap(r.hit);
  tap((await waitId('switch-business', 10000)).hit);
  await waitId('screen-business-home', 30000);
}

r = await waitId('home-quick', 15000);
for (const [k, want] of [['bill', expect.newBill], ['got', expect.got], ['item', expect.addItem], ['remind', expect.remind]])
  check(`Home's ${k} is shown exactly when the server allows it (${want})`, !!byId(`quick-${k}`, r.nodes) === want);
check(`Collect now is shown exactly when the server allows it (${expect.got})`, !!byId('home-collect', r.nodes) === expect.got);
if (SHOTS) shot('roles-staff-home');

for (let i = 0; i < 3 && !byId('screen-parties', dump()); i += 1) {
  tap((await waitId('tab-parties', 10000)).hit);
  await waitId('screen-parties', 5000);
}
r = await waitFor((n) => n.some((x) => x.text === 'Mehta Builders'), { timeout: 15000 });
check('Raju sees the customers', !!r.hit);
check(`Remind is shown exactly when the server allows it (${expect.remind})`, !!byId('party-remind', r.nodes) === expect.remind);
check(`Add customer is shown exactly when the server allows it (${expect.add})`, !!byId('parties-add', r.nodes) === expect.add);
if (SHOTS) shot('roles-staff-customers');

tap((await waitId('tab-sales', 10000)).hit);
r = await waitFor((n) => !!byId('sales-totals', n) || !!byId('sales-no-access', n) || !!byId('sales-error', n), { timeout: 15000 });
check(`Bills opens or says not available, as the server allows (${expect.readBills})`, expect.readBills ? !!byId('sales-totals', r.nodes) : !!byId('sales-no-access', r.nodes), r.nodes.map((n) => n.text).filter(Boolean).join(' | ').slice(0, 200));
check(`New bill is shown exactly when the server allows it (${expect.newBill})`, !!byId('sales-new', r.nodes) === (expect.newBill && expect.readBills));
if (SHOTS) shot('roles-staff-bills');

if (expect.readItems) {
  tap((await waitId('tab-items', 10000)).hit);
  r = await waitFor((n) => n.some((x) => x.text === 'Cement') || !!byId('items-empty', n) || !!byId('items-error', n), { timeout: 15000 });
  check(`Add item is shown exactly when the server allows it (${expect.addItem})`, !!(byId('items-add', r.nodes) || byId('items-add-first', r.nodes)) === expect.addItem, r.nodes.map((n) => n.text).filter(Boolean).join(' | ').slice(0, 160));
  if (SHOTS) shot('roles-staff-items');
  tap(byText('Cement', r.nodes));
  r = await waitId('screen-item', 15000);
  check(`Edit item is shown exactly when the server allows it (${expect.addItem})`, !!byId('item-edit', r.nodes) === expect.addItem);
  check(`Adjust stock is shown exactly when the server allows it (${expect.adjust})`, !!byId('item-adjust', r.nodes) === expect.adjust);
  check(`Archive is shown exactly when the server allows it (${expect.addItem})`, !!byId('item-archive', r.nodes) === expect.addItem);
  if (SHOTS) shot('roles-staff-item');
}
// More: each part is listed exactly when the server lets the member read it (dev's nav `permission`).
{ const back = byId('item-back', dump()); if (back) tap(back); }
tap((await waitId('tab-more', 10000)).hit);
const purch = await scrollToId('more-purchases', may.has('purchases.bill.read') ? 30000 : 8000).catch(() => null);
check(`More lists Purchases exactly when the server allows it (${may.has('purchases.bill.read')})`, !!purch?.hit === may.has('purchases.bill.read'));
const count = await scrollToId('more-stock-count', 30000).catch(() => null);
r = { nodes: dump() };
check(`More lists Move stock exactly when the server allows changing stock (${may.has('inventory.stock.adjust')})`, !!count?.hit && !!byId('more-move-stock', r.nodes) === may.has('inventory.stock.adjust'), r.nodes.map((n) => n.id).filter(Boolean).join(' ').slice(0, 300));
if (SHOTS) shot('roles-staff-more');
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('mobile roles');
