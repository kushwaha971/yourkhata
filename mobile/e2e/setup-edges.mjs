#!/usr/bin/env node
/**
 * Setup's edge cases on a real emulator, each judged by what the SERVER then
 * holds, not only by the screen:
 *   S1 a double tap on Next makes one business, not two
 *   S2 no signal on Next: said so, nothing made, works once back online
 *   S3 Android back walks the steps backwards, then leaves to the hub
 *   S4 the app killed after step 2: setup continues that business, filled in
 *   S5 a 160-letter shop name fits the screen on every step
 *
 *   node e2e/setup-edges.mjs
 */
import { execSync } from 'node:child_process';

import {
  adb, back, byId, check, clearLogcat, dump, finish, freshMobile, http, apiSignIn, jsErrors, launch, otpFor,
  overflow, reset, screenSize, shell, sleep, stop, tap, texts, type, waitFor, waitId, waitText,
  scrollToId,
} from './lib.mjs';

const mobile = freshMobile();
await apiSignIn(mobile);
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
  return waitFor((n) => byId('screen-moneybook', n) || byId('screen-business-home', n), { timeout: 30000 });
};
// The state sheet scrolls: swipe up inside it until the state is fully on screen, then tap it.
const pickState = async (code) => {
  for (let i = 0; i < 8; i += 1) {
    const nodes = dump();
    const row = byId(`setup-state-${code}`, nodes);
    const { h } = screenSize();
    if (row && row.y1 > 0 && row.y2 < h * 0.92) {
      tap(row);
      return { hit: row, nodes };
    }
    const { w } = screenSize();
    shell(`input swipe ${Math.round(w / 2)} ${Math.round(h * 0.85)} ${Math.round(w / 2)} ${Math.round(h * 0.6)} 400`);
    await sleep(500);
  }
  return { hit: null, nodes: dump() };
};

const field = async (id, text) => {
  tap((await waitId(id, 8000)).hit);
  shell('input keyevent KEYCODE_MOVE_END');
  for (let i = 0; i < 40; i += 1) shell('input keyevent KEYCODE_DEL');
  if (text) type(text);
  shell('input keyevent KEYCODE_BACK');
  await sleep(300);
};
const openSetup = async () => {
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-apps')).hit);
  await waitId('apps-businesses', 10000);
  tap(byId('apps-businesses', dump()));
  tap((await waitId('hub-start', 8000)).hit);
  return waitId('screen-setup-kind', 8000);
};
const businesses = async () => {
  const token = await apiSignIn(mobile);
  return (await http('GET', '/auth/me', { token })).json.data.tenants;
};
const fillShop = async (name) => {
  tap((await waitId('setup-kind-medical', 8000)).hit);
  await waitId('screen-setup-shop', 8000);
  await field('setup-name', name);
  await field('setup-city', 'Kanpur');
  tap(byId('setup-state', dump()));
  await pickState('09');
  await sleep(600);
};

shell('wm size reset');
shell('wm density reset');
const { w: W } = screenSize();

// S3 first, on a clean start: back walks the steps.
await signIn();
await openSetup();
tap(byId('setup-kind-kirana', dump()));
await waitId('screen-setup-shop', 8000);
back();
let r = await waitId('screen-setup-kind', 5000);
check('S3 back on Your shop returns to What do you sell?', !!r.hit);
back();
r = await waitId('screen-hub', 5000);
check('S3 back on step 1 leaves to Your businesses', !!r.hit);
check('S3 …and nothing was made', (await businesses()).length === 0);

// S2: no signal on Next.
tap(byId('hub-start', dump()));
await waitId('screen-setup-kind', 8000);
await fillShop('Gupta%sMedical');
// The API stops answering. Not the phone's Wi-Fi: a debug build then loses Metro
// too, and React Native's own warning bar covers the Next button.
const apiPid = execSync("pgrep -f 'manage.py runserver 0.0.0.0:8000'").toString().trim().split('\n')[0];
// Whatever happens next, the API is woken again: a crash here once left it paused
// and every later suite timed out against it.
process.on('exit', () => { try { execSync(`kill -CONT ${apiPid}`); } catch { /* already running */ } });
execSync(`kill -STOP ${apiPid}`);
await sleep(500);
tap(byId('setup-next', dump()));
// The request waits out its 30 s limit (the web's) on the emulator's black-holed network.
r = await waitId('setup-error', 45000);
check('S2 no answer from the server: the screen says so, and that Next again is safe', !!r.hit && texts(r.nodes).some((x) => x.startsWith('Could not reach YourKhata')), texts(r.nodes ?? dump()).join(' | '));
check('S2 …and stays on Your shop with what was typed', !!byId('screen-setup-shop', r.nodes) && texts(r.nodes).includes('Gupta Medical'));
execSync(`kill -CONT ${apiPid}`);
await sleep(2000);
// The paused server still holds the request and may make the shop when it wakes;
// that is why the words promise no second shop rather than "not saved" (S1 checks it).

// S1: back online, a double tap on Next.
const next = byId('setup-next', dump());
tap(next);
tap(next);
r = await waitId('screen-setup-gst', 20000);
check('S1 Next, tapped twice, opens GST', !!r.hit);
await sleep(1500);
let mine = await businesses();
check('S1 …and the server has ONE business', mine.length === 1, mine.map((x) => x.name).join(', '));

// S4: the app killed on GST, then opened again.
stop();
launch();
await waitFor((n) => byId('screen-moneybook', n) || byId('screen-business-home', n) || byId('screen-setup-kind', n), { timeout: 30000 });
if (!byId('screen-setup-kind', dump())) await openSetup();
tap((await waitId('setup-kind-medical', 8000)).hit);
r = await waitFor((n) => texts(n).includes('Gupta Medical'), { timeout: 8000 });
check('S4 reopened, setup continues the same shop, filled in', !!r.hit && texts(r.nodes).includes('Kanpur') && texts(r.nodes).includes('Uttar Pradesh'), texts(r.nodes ?? dump()).join(' | '));
tap(byId('setup-next', dump()));
await waitId('screen-setup-gst', 20000);
tap(byId('setup-finish', dump()));
r = await waitId('screen-setup-ready', 20000);
check('S4 …and finishes it', !!r.hit);
mine = await businesses();
check('S4 …still one business on the server', mine.length === 1, mine.map((x) => x.name).join(', '));

// S5: the longest name the server allows.
tap(byId('setup-open', dump()));
await waitId('screen-business-home', 15000);
tap((await waitId('greeting-title', 8000)).hit);
tap((await waitId('switch-all', 8000)).hit); // ▾ opens the switcher sheet; its last row is the full page
tap((await waitId('hub-start', 8000)).hit);
await waitId('screen-setup-kind', 8000);
const long = 'Shri%sGanesh%sKirana%sand%sGeneral%sStore%s'.repeat(4).slice(0, 190);
await fillShop(long);
const over = (label) => {
  const o = overflow(dump(), W);
  check(`S5 a long name: ${label} fits the screen`, o.length === 0, o.map((n) => n.text || n.id).join(', '));
};
over('Your shop');
tap(byId('setup-next', dump()));
await waitId('screen-setup-gst', 20000);
over('GST');
tap(byId('setup-finish', dump()));
await waitId('screen-setup-ready', 20000);
over('ready');

const warns = adb('logcat', '-d', '-s', 'ReactNativeJS:W').split('\n').filter((l) => / W ReactNativeJS/.test(l));
console.log('JS warnings:', warns.slice(0, 5).join('\n'));
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('mobile setup edges');
