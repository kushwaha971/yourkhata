#!/usr/bin/env node
/**
 * Business · Vehicles for an auto-parts shop on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/vehicles.mjs [--shots]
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
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Sai Auto Parts', business_type: 'auto_parts', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: an auto-parts shop has part_numbers', (me.active_tenant?.features ?? []).includes('part_numbers'), JSON.stringify(me.active_tenant?.features));
const unitsList = (await http('GET', '/units', { token })).json.data ?? [];
const nos = unitsList.find((u) => u.code === 'NOS') ?? unitsList[0];
const dosa = (await http('POST', '/items', { token, key: `dosa-${mobile}`, body: { name: 'Brake shoe', unit_id: nos.id, selling_price: '80.00', purchase_price: '40.00', tax_code: 'GST5', track_stock: false } })).json.data; // a café's menu does not keep stock (FOOD preset)
check('seed: an item on the menu', !!dosa?.id, JSON.stringify(dosa).slice(0, 120));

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
  // Vehicles: a bill with a vehicle number typed on the phone makes the vehicle, which opens with that bill.
  const vno = `MH12AB${hi ? '2' : '1'}234`;
  tap((await waitId('tab-sales', 10000)).hit);
  // With no bills yet the button is the empty state's; after, the floating one.
  {
    const r = await waitFor((n) => byId('sales-new', n) || byId('sales-new-first', n), { timeout: 10000 });
    tap(r.hit);
  }
  await typeInto('new-bill-vehicle', vno);
  shell('input keyevent 66');
  await sleep(500);
  hideKeyboard();
  await sleep(500);
  fits(`New bill with a vehicle ${at}`, width);
  if (SHOTS) shot(`vehicle-bill-${size}`);
  tap((await waitText('Brake shoe', 10000)).hit);
  tap((await waitId('bill-dock-add', 5000)).hit);
  await sleep(300);
  tap((await waitId('new-bill-save', 5000)).hit);
  await waitId('bill-total', 20000);
  const vehicles = (await http('GET', `/sales/vehicles?q=${vno}`, { token })).json.data?.vehicles ?? [];
  check(`the bill made vehicle ${vno} on the server, with 1 bill ${at}`, vehicles.some((v) => v.number === vno && v.bills === 1), JSON.stringify(vehicles));
  tap((await waitId('bill-back', 8000)).hit);
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-vehicles')).hit);
  tap((await waitText(vno, 10000)).hit);
  const shown = (await waitId('vehicle-bills', 10000)).hit?.text;
  check(`…and its page shows 1 bill ${at}`, shown === '1', shown);
  fits(`A vehicle ${at}`, width);
  if (SHOTS) shot(`vehicle-${size}`);
  tap((await waitId('vehicle-back', 5000)).hit);
  tap((await waitId('vehicles-back', 5000)).hit);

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
finish('mobile vehicles');
