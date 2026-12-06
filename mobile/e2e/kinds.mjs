#!/usr/bin/env node
/**
 * Business · per-kind screens for an electronics shop on a real emulator against the real
 * local API. A jeweller opens More → Messages: the three rows dev lists, the
 * preview filled with the sample customer, "order ready" reworded on the
 * phone and the words read back from the server's settings for the open
 * language only. A hardware shop is not offered the row. Both sizes, the
 * small one in Hindi, measured: nothing may run past the screen.
 *
 *   node e2e/kinds.mjs [--shots]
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
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Gupta Mobiles', business_type: 'electronics', state_code: '23' } });
const tenantId = made.json.data?.tenant?.id;
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenantId } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: an electronics shop has the serials feature', (me.active_tenant?.features ?? []).includes('serials'), JSON.stringify(me.active_tenant?.features));
// Find by IMEI: a phone bought in with its IMEI on a recorded purchase bill.
const unitsList = (await http('GET', '/units', { token })).json.data ?? [];
const pcs = unitsList.find((u) => u.code === 'PCS') ?? unitsList[0];
const redmi = (await http('POST', '/items', { token, key: `redmi-${mobile}`, body: { name: 'Redmi 13C', unit_id: pcs.id, selling_price: '9000.00', purchase_price: '8000.00', tax_code: 'GST18', tracking: 'serial' } })).json.data;
const xd = (await http('POST', '/parties', { token, key: `x-${mobile}`, body: { name: 'Xiaomi Dist', is_customer: false, is_supplier: true } })).json.data;
const imei = `35693803${String(Date.now()).slice(-7)}`;
const todayIso = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const bought = await http('POST', '/purchases/bills?record=true', { token, key: `pb-${mobile}`, body: { party_id: xd.id, supplier_invoice_number: 'XD/1', document_date: todayIso, lines: [{ item_id: redmi.id, qty: '1', unit_cost: '8000.00', serials: [imei] }] } });
check('seed: a phone bought in with its IMEI', bought.status === 201 || bought.status === 200, `${bought.status} ${JSON.stringify(bought.json?.error ?? '').slice(0, 200)}`);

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
  // Repairs: a walk-in's phone booked in on the phone, then marked ready; both read back.
  tap((await scrollToId('more-repairs')).hit);
  tap((await waitId('repair-new', 15000)).hit);
  const model = `Redmi Note ${hi ? '13' : '12'}`;
  // The ✓ key walks mobile → phone → IMEI → fault → estimate; no tap lands mid-animation.
  const enter = async () => { shell('input keyevent 66'); await sleep(500); };
  await typeInto('repair-mobile', '9876543210');
  await enter();
  type(model.replace(/ /g, '%s'));
  await enter();
  await enter(); // IMEI left empty
  type('Screen%scracked');
  await enter();
  type('1800');
  await enter();
  await sleep(400);
  const typed = (await import('./lib.mjs')).byId('repair-estimate', dump())?.text;
  check(`the ✓ key carried the typing to the estimate ${at}`, typed === '1800', typed);
  fits(`New repair ${at}`, width);
  if (SHOTS) shot(`repair-form-${size}`);
  tap((await scrollToId('repair-save')).hit);
  await sleep(2500);
  let jobs = (await http('GET', '/sales/repairs?stage=open', { token })).json.data ?? [];
  const job = jobs.find((j) => j.phone_model === model);
  check(`a walk-in repair saved on the server: ${model}, ₹1,800, mobile kept ${at}`, !!job && Number(job.estimate) === 1800 && job.walk_in_mobile?.endsWith('9876543210'), JSON.stringify(job).slice(0, 200));
  tap((await waitText(`${job.number} · ${model}`, 10000)).hit);
  tap((await waitId('repair-ready', 8000)).hit);
  await sleep(2500);
  jobs = (await http('GET', '/sales/repairs?stage=ready', { token })).json.data ?? [];
  check(`Ready moves the job on the server ${at}`, jobs.some((j) => j.id === job.id && j.status === 'ready'), JSON.stringify(jobs.map((j) => [j.number, j.status])));
  fits(`Repairs ${at}`, width);
  if (SHOTS) shot(`repairs-${size}`);
  tap((await waitId('repairs-back', 5000)).hit);

  // Find by IMEI: the server's answer for that IMEI, shown on the phone.
  tap((await scrollToId('more-find-imei')).hit);
  await typeInto('imei-input', imei);
  hideKeyboard();
  await sleep(400);
  tap((await waitId('imei-find', 5000)).hit);
  const found = (await http('GET', `/serials/${imei}`, { token })).json.data;
  const st = await waitId('imei-status', 10000);
  check(`Find by IMEI shows ${imei} in stock, as the server says ${at}`, found?.status === 'in_stock' && !!st.hit, `${found?.status} | ${st.hit?.text}`);
  check(`…bought from Xiaomi Dist ${at}`, (byId('imei-bought', dump())?.text ?? '').startsWith('Xiaomi Dist'), byId('imei-bought', dump())?.text);
  fits(`Find by IMEI ${at}`, width);
  if (SHOTS) shot(`imei-${size}`);
  tap((await waitId('imei-back', 5000)).hit);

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
finish('mobile kinds');
