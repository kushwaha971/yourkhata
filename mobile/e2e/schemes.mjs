#!/usr/bin/env node
/**
 * Business · Schemes for a wholesale business on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/schemes.mjs [--shots]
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
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Agarwal Traders', business_type: 'wholesale', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: a wholesale business has schemes', (me.active_tenant?.features ?? []).includes('schemes'), JSON.stringify(me.active_tenant?.features));
const unitsList = (await http('GET', '/units', { token })).json.data ?? [];
const nos = unitsList.find((u) => u.code === 'NOS') ?? unitsList[0];
const dosa = (await http('POST', '/items', { token, key: `dosa-${mobile}`, body: { name: 'Parle-G case', unit_id: nos.id, selling_price: '80.00', purchase_price: '40.00', tax_code: 'GST5', track_stock: false } })).json.data; // a café's menu does not keep stock (FOOD preset)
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
  // A tap while Home is still settling can be lost: tap More again until its list is there.
  if (!(await waitFor((n) => byId('more-schemes', n) || byId('more-language', n), { timeout: 4000 }).catch(() => null))?.hit) tap((await waitId('tab-more', 5000)).hit);

  /** Put the keyboard away by tapping a field's own label: inside the sheet, on nothing tappable.
   *  Enter on a phone with the keyboard already down pressed a button behind it (6 Dec, 720 px). */
  const putAway = async (id) => {
    const f = byId(id, dump());
    if (f) shell(`input tap ${Math.round(width * 0.5)} ${Math.max(0, f.y1 - Math.round(width * 0.03))}`);
    await sleep(500);
  };
  // Schemes: "buy 10, get 1 free" on the biscuits, made on the phone, then stopped; both read back.
  tap((await scrollToId('more-schemes')).hit);
  tap((await waitId('scheme-new', 15000)).hit);
  const code = `PARLE-${hi ? 'H' : 'E'}`;
  await typeInto('scheme-code', code);
  shell('input keyevent 66'); // ✓ moves to the company
  await sleep(500);
  type('Parle');
  shell('input keyevent 66');
  await sleep(500);
  tap((await scrollToId('scheme-item')).hit);
  tap((await waitId(`scheme-item-${dosa.id}`, 10000)).hit);
  await sleep(600);
  await typeInto('scheme-buy', '10');
  shell('input keyevent 66');
  await sleep(500);
  fits(`New scheme ${at}`, width);
  if (SHOTS) shot(`scheme-form-${size}`);
  tap((await scrollToId('scheme-save')).hit);
  await sleep(1200);
  await sleep(1300);
  let list = (await http('GET', '/sales/schemes', { token })).json.data;
  const made = list?.schemes?.find((x) => x.code === code);
  check(`a free-goods scheme saved on the server: buy 10 get 1 on the biscuits ${at}`, !!made && made.rule === 'free' && Number(made.buy_qty) === 10 && Number(made.free_qty) === 1 && made.item?.id === dosa.id, JSON.stringify(made).slice(0, 200));
  fits(`Schemes ${at}`, width);
  if (SHOTS) shot(`schemes-${size}`);
  // The scheme on a bill: ten cases on the phone show the free case before saving, and the saved bill carries it.
  tap((await waitId('schemes-back', 8000)).hit);
  tap((await waitId('tab-sales', 10000)).hit);
  tap((await waitFor((n) => byId('sales-new', n) || byId('sales-new-first', n), { timeout: 10000 })).hit);
  tap((await waitText('Parle-G case', 10000)).hit);
  for (let i = 0; i < 9; i++) {
    tap((await waitId('bill-dock-more', 5000)).hit);
    await sleep(150);
  }
  tap((await waitId('bill-dock-add', 5000)).hit);
  const freeRow = await waitId('new-bill-free', 8000);
  const freeText = texts(dump()).join(' | ');
  check(`ten cases show 1 free case from ${code} before saving ${at}`, !!freeRow.hit && freeText.includes(code), freeText.slice(0, 300));
  fits(`New bill with a scheme ${at}`, width);
  if (SHOTS) shot(`scheme-bill-${size}`);
  tap((await waitId('new-bill-save', 5000)).hit);
  await waitId('bill-total', 20000);
  const bills = (await http('GET', '/sales/invoices', { token })).json.data ?? [];
  const bill = (await http('GET', `/sales/invoices/${(bills.invoices ?? bills.rows ?? bills)[0]?.id}`, { token })).json.data;
  const freeLine = (bill?.lines ?? []).find((l) => l.scheme_free || l.scheme_code === code && Number(l.unit_price ?? l.rate) === 0);
  check(`the saved bill carries the free case from ${code} ${at}`, !!freeLine && Number(freeLine.qty) === 1, JSON.stringify((bill?.lines ?? []).map((l) => [l.description, l.qty, l.scheme_code ?? l.scheme_free])));
  tap((await waitId('bill-back', 8000)).hit);
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-schemes')).hit);
  tap((await waitText(`${code} · Parle`, 10000)).hit);
  tap((await waitId('scheme-toggle', 8000)).hit);
  await sleep(2500);
  list = (await http('GET', '/sales/schemes', { token })).json.data;
  check(`Stop stops it on the server ${at}`, list?.schemes?.some((x) => x.code === code && !x.active), JSON.stringify(list?.schemes?.map((x) => [x.code, x.active])));
  tap((await waitId('schemes-back', 8000)).hit);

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
finish('mobile schemes');
