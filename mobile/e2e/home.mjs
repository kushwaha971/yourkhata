#!/usr/bin/env node
/**
 * Business · Home, on a real emulator against the real local API. A starred
 * shop opens on its Home (the owner's landing rule); the figures on screen are
 * the server's `/reports/dashboard`, read here independently and compared; the
 * first day's checklist counts what the server says is done; every row,
 * shortcut and tab opens the phone's own screen; Switch opens the hub. Measured at both
 * sizes and in Hindi: nothing may run past the screen.
 *
 *   node e2e/home.mjs [--shots]
 */
import { markLog, requestsSince, scrollToId,
  apiSignIn, back, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch,
  otpFor, overflow, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = ['1080x2400', '720x1280'];
const DENSITY = { '720x1280': 320 };
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);

// One shop, setup finished, starred in the Business app; one customer who owes ₹4,500.
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Sharma Kirana Store', business_type: 'kirana', state_code: '23', locale: 'en' } });
const shop = made.json.data?.tenant;
const sw = await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: shop?.id } });
token = sw.json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const party = await http('POST', '/parties', { token, key: `p-${mobile}`, body: { name: 'Ramesh Kumar', type: 'customer' } });
const gave = await http('POST', `/parties/${party.json.data?.id}/ledger-entries`, {
  token,
  key: `e-${mobile}`,
  body: { party_id: party.json.data?.id, direction: 'debit', amount: '4500.00', entry_date: today, note: 'Rice and dal' },
});
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const dash = (await http('GET', '/reports/dashboard?refresh=true', { token })).json.data;
check('seed: shop, customer and entry made', !!shop?.id && party.status === 201 && gave.status === 201, `${party.status} ${gave.status} ${JSON.stringify(gave.json).slice(0, 160)}`);
// To collect counts SHOP balances (bills), not a hand entry (reports/selectors/dashboard.py,
// shop_customer_balance): the screen is checked against whatever the server says.
check('seed: the server answered Home', !!dash?.tiles?.to_collect, JSON.stringify(dash?.tiles?.to_collect));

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

for (const size of SIZES) {
  shell(`wm size ${size}`);
  if (DENSITY[size]) shell(`wm density ${DENSITY[size]}`);
  else shell('wm density reset');
  const { w: W } = screenSize();
  const at = `@ ${size}`;

  let r = await signIn();
  check(`a starred shop opens on its Home ${at}`, !!r.hit);
  r = await waitText(rupees(dash.tiles.to_collect.amount), 15000);
  const shown = texts(r.nodes);
  check(`the shop's name is the title ${at}`, shown.includes('Sharma Kirana Store'), shown.join(' | '));
  check(`To collect is the server's figure ${at}`, shown.includes(rupees(dash.tiles.to_collect.amount)), shown.join(' | '));
  check(`Sales today is the server's figure ${at}`, shown.includes(rupees(dash.tiles.today_sales.amount)) && shown.includes('0 bills'), shown.join(' | '));
  // The server says there is a party and no item or bill: shop + parties done.
  check(`the first-day checklist counts what is done ${at}`, shown.includes('Get started · 2 of 4 done'), shown.join(' | '));
  fits(`Home ${at}`, W);
  if (SHOTS) shot(`home-${size}`);

  // Home's rows and shortcuts open the phone's own screens; none falls back to the website page.
  tap(byId('home-row-items', dump()));
  r = await waitId('screen-items', 8000);
  check(`the checklist's items row opens the Items tab ${at}`, !!r.hit && !byId('web-part-back', r.nodes));
  tap((await waitId('tab-home', 8000)).hit);
  await waitId('screen-business-home', 8000);
  tap((await waitId('quick-item', 8000)).hit);
  r = await waitId('screen-item-form', 8000);
  check(`Add item opens the item form ${at}`, !!r.hit);
  fits(`item form from Home ${at}`, W);
  back();
  r = await waitId('screen-business-home', 8000);
  check(`Android back returns to Home ${at}`, !!r.hit);
  for (const k of ['got', 'remind']) {
    markLog();
    tap((await waitId(`quick-${k}`, 8000)).hit);
    r = await waitId('screen-parties', 8000);
    await sleep(1500);
    const asked = requestsSince().filter((q) => q.path.startsWith('/api/v1/parties?'));
    check(`…and the list asked the server for those who owe ${at}`, asked.some((q) => /balance=(owes_me|receivable|due)/.test(q.path)), asked.map((q) => q.path).join(' | '));
    check(`${k === 'got' ? 'Got money' : 'Remind'} opens the customers who owe ${at}`, !!r.hit && !byId('web-part-back', r.nodes));
    tap((await waitId('tab-home', 8000)).hit);
    await waitId('screen-business-home', 8000);
  }
  for (const [tab, id] of [['sales', 'screen-sales'], ['items', 'screen-items']]) {
    tap((await waitId(`tab-${tab}`, 8000)).hit);
    r = await waitId(id, 8000);
    check(`the ${tab} tab opens its own screen ${at}`, !!r.hit);
  }
  tap(byId('tab-home', dump()));
  await waitId('screen-business-home', 8000);

  tap(byId('greeting-title', dump()));
  tap((await waitId('switch-all', 8000)).hit); // ▾ opens the switcher sheet; its last row is the full page
  r = await waitId('screen-hub', 8000);
  check(`Switch opens Your businesses ${at}`, !!r.hit);
  tap(byText('Sharma Kirana Store', dump()));
  r = await waitId('screen-business-home', 8000);
  check(`…and the shop opens back on Home ${at}`, !!r.hit);

  // Hindi, measured.
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-language')).hit);
  tap((await waitId('lang-hi', 5000)).hit);
  r = await waitText('लेने हैं', 10000);
  if (!r.hit) {
    tap(byId('tab-home', dump()));
    r = await waitText('लेने हैं', 10000);
  }
  check(`Home in Hindi ${at}`, !!r.hit && texts(r.nodes).includes('आज की बिक्री'), texts(r.nodes).join(' | '));
  fits(`Home in Hindi ${at}`, W);
  if (SHOTS) shot(`home-hi-${size}`);

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
}
shell('wm size reset');
shell('wm density reset');
finish('mobile home');
