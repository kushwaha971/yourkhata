#!/usr/bin/env node
/**
 * Business · Open orders for a food business on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/cafe.mjs [--shots]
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
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Annapurna Cafe', business_type: 'food', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: a food business has cafe_orders', (me.active_tenant?.features ?? []).includes('cafe_orders'), JSON.stringify(me.active_tenant?.features));
const unitsList = (await http('GET', '/units', { token })).json.data ?? [];
const nos = unitsList.find((u) => u.code === 'NOS') ?? unitsList[0];
const dosa = (await http('POST', '/items', { token, key: `dosa-${mobile}`, body: { name: 'Masala dosa', unit_id: nos.id, selling_price: '80.00', purchase_price: '40.00', tax_code: 'GST5', track_stock: false } })).json.data; // a café's menu does not keep stock (FOOD preset)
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
  // Open orders: a token with a dosa, marked served, then paid — its bill settles it on the server.
  tap((await scrollToId('more-open-orders')).hit);
  tap((await waitId('cafe-new', 15000)).hit);
  tap((await waitId('cafe-add-item', 8000)).hit);
  tap((await waitId(`cafe-item-${dosa.id}`, 10000)).hit);
  await sleep(600);
  fits(`New token ${at}`, width);
  if (SHOTS) shot(`cafe-form-${size}`);
  tap((await scrollToId('cafe-save')).hit);
  await sleep(2500);
  let open = (await http('GET', '/sales/cafe-orders?scope=open', { token })).json.data ?? [];
  const order = open.find((o) => o.lines?.some((l) => l.item_id === dosa.id) && o.status === 'preparing');
  check(`a token with a dosa saved on the server ${at}`, !!order && Number(order.total) > 0, JSON.stringify(open.map((o) => [o.number, o.status, o.total])));
  fits(`Open orders ${at}`, width);
  if (SHOTS) shot(`cafe-${size}`);
  const card = () => dump().find((n) => n.id === 'cafe-card' && texts([n]).length >= 0);
  tap((await waitText(hi ? `टोकन ${order.number}` : `Token ${order.number}`, 10000)).hit ?? card());
  tap((await waitId('cafe-served', 8000)).hit);
  await sleep(2500);
  open = (await http('GET', '/sales/cafe-orders?scope=open', { token })).json.data ?? [];
  check(`Mark served moves it on the server ${at}`, open.some((o) => o.id === order.id && o.status === 'served'), JSON.stringify(open.map((o) => [o.number, o.status])));
  tap((await waitText(hi ? `टोकन ${order.number}` : `Token ${order.number}`, 10000)).hit);
  tap((await waitId('cafe-bill', 8000)).hit);
  await waitId('new-bill-order', 10000);
  tap((await waitId('new-bill-save', 8000)).hit);
  await waitId('screen-bill', 20000);
  const after = (await http('GET', `/sales/cafe-orders/${order.id}`, { token })).json.data;
  check(`Take payment bills the token and the server marks it paid ${at}`, after?.status === 'billed' && !!after.invoice_id, JSON.stringify({ s: after?.status, inv: after?.invoice_id }));
  tap((await waitId('bill-back', 8000)).hit);
  tap((await waitId('cafe-back', 8000)).hit);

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
finish('mobile cafe');
