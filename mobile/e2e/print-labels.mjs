#!/usr/bin/env node
/**
 * Print labels (dev's /items/labels, D P2) on the phone, against the live API,
 * on both sizes: an item with a barcode is found by search, two labels are
 * asked for, Print opens Android's own print screen (the system print spooler),
 * and the page handed to it holds exactly two labels carrying the item's
 * barcode and price under the business's name. The debug build keeps a copy of
 * that page (files/e2e-printed.html) so the content is read back, not guessed.
 *
 *   node e2e/print-labels.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, screenSize, scrollToId, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const PKG = 'in.yourkhata.app';
const focus = () => shell('dumpsys window | grep mCurrentFocus');
let lastCodeAt = 0;

for (const [size, density] of [['1080x2400', null], ['720x1280', 320]]) {
  shell(`wm size ${size}`);
  shell(density ? `wm density ${density}` : 'wm density reset');
  const m = freshMobile();
  let token = await apiSignIn(m);
  const made = await http('POST', '/tenants', { token, key: `t-${m}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
  token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
  for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
  const me = (await http('GET', '/auth/me', { token })).json.data;
  await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
  const units = (await http('GET', '/units', { token })).json.data ?? [];
  const bag = units.find((u) => u.code === 'BAG') ?? units[0];
  const barcode = `890${m.slice(-9)}`;
  const item = await http('POST', '/items', { token, key: `i-${m}`, body: { name: 'Ambuja Cement', unit_id: bag.id, selling_price: '390.00', purchase_price: '350.00', tax_code: 'GST18', barcode } });
  check(`${size} seed: an item with a barcode`, item.status === 201, JSON.stringify(item.json?.error ?? '').slice(0, 160));

  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(m.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  tap(byId('login-send', dump()));
  lastCodeAt = Date.now();
  await waitText('Enter the code', 15000);
  const code = await otpFor(m);
  tap(byId('login-code', dump()));
  type(code);
  await waitId('screen-business-home', 30000);
  shell(`run-as ${PKG} rm -f files/e2e-printed.html`);

  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-print-labels')).hit);
  await waitId('labels-empty', 10000);
  const { w } = screenSize();
  check(`${size}: Print labels opens on the phone, not the website`, !!byId('screen-print-labels', dump()));
  tap(byId('labels-search', dump()));
  type('Ambuja');
  const found = await waitId('labels-found', 10000);
  check(`${size}: search finds the item with its barcode`, !!found.hit && texts(dump()).includes(barcode));
  tap(found.hit);
  const count = await waitId('labels-count', 8000);
  tap(count.hit);
  shell('input keyevent 67');
  type('2');
  shell('input keyevent 4');
  await sleep(800);
  check(`${size}: the print button says 2 labels`, texts(dump()).includes('Print 2 labels'), texts(dump()).slice(-6).join(' | '));
  check(`${size}: nothing off the screen`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  shot(`labels-${size}`);
  tap(byId('labels-print', dump()));
  const spooler = await waitFor(() => /printspooler/.test(focus()), { timeout: 15000 });
  check(`${size}: Android's print screen opens`, !!spooler.hit, focus());
  await sleep(2500);
  shot(`labels-print-${size}`);
  const html = shell(`run-as ${PKG} cat files/e2e-printed.html`);
  check(`${size}: the printer gets 2 labels`, (html.match(/class="l"/g) ?? []).length === 2, html.slice(0, 120));
  check(`${size}: each carries the business, the barcode and the price`, html.includes('Patel Hardware') && html.includes(`${barcode} · ₹390`), html.slice(-300));
  shell('input keyevent 4');
  await sleep(1500);
  if (/printspooler/.test(focus())) { shell('input keyevent 4'); await sleep(1000); }
  check(`${size}: Back returns to Print labels`, !!(await waitId('labels-print', 8000)).hit);
}
shell('wm size reset');
shell('wm density reset');
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('print labels');
