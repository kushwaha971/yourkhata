#!/usr/bin/env node
/**
 * Look (Light / Dark) on a real emulator, the website's rule: the app opens
 * Light even when the PHONE is set to dark, switches to Dark only when the
 * person chooses it in Your profile, and is still Dark after the app is
 * closed and opened again. Colours are SAMPLED from the screen's pixels, not
 * read from code: the page background must be the light canvas or the dark
 * one, measured.
 *
 *   node e2e/theme.mjs [--shots]
 */
import { execFileSync } from 'node:child_process';

import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor,
  reset, screenSize, shell, shot, sleep, stop, tap, type, waitId, waitText, scrollToId,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });

/** One pixel's RGB from a raw screencap (header 12 or 16 bytes, RGBA). */
const pixel = (x, y) => {
  const raw = execFileSync(process.env.ADB ?? 'adb', ['exec-out', 'screencap'], { maxBuffer: 64 << 20 });
  const w = raw.readUInt32LE(0);
  const h = raw.readUInt32LE(4);
  const header = raw.length - w * h * 4;
  const o = header + (y * w + x) * 4;
  return [raw[o], raw[o + 1], raw[o + 2]];
};
const hex = (p) => `#${p.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const lum = (p) => (p[0] + p[1] + p[2]) / 3;

shell('wm size reset');
shell('wm density reset');
const { w, h } = screenSize();
shell('cmd uimode night yes'); // the PHONE is dark; the app must still open Light
reset();
clearLogcat();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(mobile.slice(3));
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
const code = await otpFor(mobile);
tap(byId('login-code', dump()));
type(code);
await waitId('screen-business-home', 30000);
await sleep(1500);
// A spot of page background: low on the screen, at the left edge, above the tabs.
const spot = [8, Math.round(h * 0.7)];
let p = pixel(...spot);
check('opens Light though the phone is set to dark', lum(p) > 200, hex(p));
if (SHOTS) shot('theme-light-home');

tap((await waitId('tab-more', 10000)).hit);
tap((await scrollToId('more-me')).hit);
tap((await scrollToId('me-look')).hit && (await waitId('me-look-dark', 5000)).hit);
await sleep(1200);
p = pixel(...spot);
check('choosing Dark turns the profile dark at once', lum(p) < 60, hex(p));
if (SHOTS) shot('theme-dark-profile');

stop();
await sleep(800);
launch();
await waitId('screen-business-home', 60000);
await sleep(1500);
p = pixel(...spot);
check('still Dark after the app is closed and opened again', lum(p) < 60, hex(p));
if (SHOTS) shot('theme-dark-home');

// Back to Light, and it stays Light after a restart too.
tap((await waitId('tab-more', 10000)).hit);
tap((await scrollToId('more-me')).hit);
await scrollToId('me-look');
tap((await waitId('me-look-light', 5000)).hit);
stop();
await sleep(800);
launch();
await waitId('screen-business-home', 60000);
await sleep(1500);
p = pixel(...spot);
check('Light chosen again is kept too', lum(p) > 200, hex(p));
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
shell('cmd uimode night no');
finish('mobile theme');
