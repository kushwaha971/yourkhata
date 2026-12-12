#!/usr/bin/env node
/**
 * The Apps hub ("Your businesses"), on a real emulator against the real local
 * API: the rows are the server's memberships, opening another business is a
 * switch the SERVER makes (asserted on the network, not on the screen), an app
 * the phone does not have says so by name with a way back, and Money Book is
 * one tap away. Measured, not read: nothing may run past the screen at either
 * size, in English or Hindi.
 *
 *   node e2e/hub.mjs [--shots]
 *
 * Needs what journey.mjs needs: the API on :8000 (console OTP, fixed dev
 * code), Metro on :8081, the debug app installed.
 */
import {
  apiSignIn, back, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog,
  otpFor, overflow, requestsSince, reset, screenSize, shell, shot, sleep, tap, texts, type, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = ['1080x2400', '720x1280'];
const DENSITY = { '720x1280': 320 };

// Two businesses this person owns: the second is created last, so the session
// opens in it, and the hub has a Current one and one to switch to.
const mobile = freshMobile();
const token = await apiSignIn(mobile);
const made = [];
// A switch issues a new token pair; the next request must carry the new one.
let seedToken = token;
for (const [name, kind] of [['Sharma Kirana Store', 'kirana'], ['Sharma Medical', 'medical']]) {
  const res = await http('POST', '/tenants', { token: seedToken, key: `t-${mobile}-${name}`, body: { name, business_type: kind, state_code: '23', locale: 'en' } });
  const tenant = res.json.data?.tenant;
  made.push(tenant);
  if (!tenant?.id) continue;
  // Finish its setup: an unfinished business is RESUMED by the next create
  // instead of a second one being made (onboarding.resumable_onboarding).
  const sw = await http('POST', '/auth/switch-tenant', { token: seedToken, body: { tenant_id: tenant.id } });
  seedToken = sw.json.data?.access_token ?? seedToken;
  // The server moves the wizard one step per request (clamped), so walk it.
  for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token: seedToken, body: { onboarding_step: step } });
}
check('seed: the API made both businesses', made.every((t) => t?.id), JSON.stringify(made));
if (!made.every((t) => t?.id)) finish('mobile hub');
const me = (await http('GET', '/auth/me', { token: seedToken })).json.data;
const names = (me?.tenants ?? []).map((t) => t.name);
check('seed: the session lists both', names.includes('Sharma Kirana Store') && names.includes('Sharma Medical'), names.join(', '));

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
  return waitId('screen-moneybook', 30000);
};

const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};
const openHub = async () => {
  tap(byId('tab-more', dump()));
  await waitId('more-apps', 10000);
  tap(byId('more-apps', dump()));
  await waitId('apps-businesses', 10000);
  tap(byId('apps-businesses', dump()));
  return waitId('screen-hub', 10000);
};

for (const size of SIZES) {
  shell(`wm size ${size}`);
  if (DENSITY[size]) shell(`wm density ${DENSITY[size]}`);
  else shell('wm density reset');
  const { w: W } = screenSize();
  const at = `@ ${size}`;

  check(`signs in ${at} (no star: Money Book, the owner's landing rule)`, !!(await signIn()).hit);
  let r = await openHub();
  check(`More opens Your businesses ${at}`, !!r.hit);
  r = await waitText('Sharma Medical', 10000);
  const shown = texts(r.nodes);
  check(`both businesses are listed ${at}`, shown.includes('Sharma Kirana Store') && shown.includes('Sharma Medical'), shown.join(' | '));
  check(`each row says role and app ${at}`, shown.filter((t) => t === 'Owner · Business app').length === 2, shown.join(' | '));
  check(`the open business is marked Current ${at}`, !!byId('hub-current', r.nodes));
  check(`Personal: My Money Book ${at}`, shown.includes('My Money Book'));
  fits(`hub ${at}`, W);
  if (SHOTS) shot(`hub-${size}`);

  // Open the one that is NOT current: the server must switch first.
  // The one NOT beside the Current badge, read off the screen this app drew.
  const badge = byId('hub-current', r.nodes);
  const other = made.find((t) => {
    const row = byText(t.name, r.nodes);
    return row && (!badge || Math.abs(row.y1 - badge.y1) > 60);
  }) ?? made[0];
  markLog();
  tap(byText(other.name, dump()));
  r = await waitId('screen-business-home', 15000);
  const switched = requestsSince().filter((q) => q.path.includes('/auth/switch-tenant'));
  check(`opening the other business switches on the server once ${at}`, switched.length === 1 && switched[0].status === 200, JSON.stringify(switched));
  check(`…and opens that shop's Business Home, under its name ${at}`, !!r.hit && !!byText(other.name, r.nodes), texts(r.nodes).join(' | '));
  if (SHOTS) shot(`hub-opened-${size}`);

  tap(byId('greeting-title', dump()));
  tap((await waitId('switch-all', 8000)).hit); // ▾ opens the switcher sheet; its last row is the full page
  r = await waitId('screen-hub', 10000);
  check(`Home's Switch returns to the hub ${at}`, !!r.hit);
  r = await waitText('Current', 5000);
  const currentRow = byId('hub-current', r.nodes);
  const otherRow = byText(other.name, r.nodes);
  check(`…where the business just opened is now Current ${at}`, !!currentRow && !!otherRow && Math.abs(currentRow.y1 - otherRow.y1) < 60);

  tap(byId('hub-moneybook', dump()));
  r = await waitId('screen-moneybook', 10000);
  check(`My Money Book opens the book ${at}`, !!r.hit);

  // Hindi: the same screen, measured.
  tap(byId('tab-more', dump()));
  await waitId('more-language', 10000);
  tap(byId('more-language', dump()));
  await waitId('lang-hi', 5000);
  tap(byId('lang-hi', dump()));
  // A language change rebuilds Money Book on its first tab (RootNavigator keys it on locale).
  await waitId('tab-more', 10000);
  tap(byId('tab-more', dump()));
  await waitId('more-apps', 10000);
  tap(byId('more-apps', dump()));
  await waitId('apps-businesses', 10000);
  tap(byId('apps-businesses', dump()));
  r = await waitText('आपके व्यापार', 10000);
  check(`the hub in Hindi ${at}`, !!r.hit && texts(r.nodes).includes('मेरी मनी बुक'), texts(r.nodes).join(' | '));
  fits(`hub in Hindi ${at}`, W);
  if (SHOTS) shot(`hub-hi-${size}`);
  back();
  await waitId('screen-moneybook', 10000);
  tap(byId('tab-more', dump()));
  await waitId('more-language', 10000);
  tap(byId('more-language', dump()));
  await waitId('lang-en', 5000);
  tap(byId('lang-en', dump()));
  await sleep(800);

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
}
shell('wm size reset');
shell('wm density reset');
finish('mobile hub');
