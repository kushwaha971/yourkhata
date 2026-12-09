#!/usr/bin/env node
/**
 * WLB-01 on a real emulator: a business that saved its own colour on the
 * website opens on the phone in that colour. Sampled from the screen's pixels:
 * the balance card on Home must be the business's purple, not the product teal.
 *
 *   node e2e/branding.mjs [--shots]
 */
import { execFileSync } from 'node:child_process';

import {
  API, apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor,
  reset, scrollToId, shell, shot, sleep, tap, type, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const PURPLE = '#7b1fa2';
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
let me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });

// The website's Branding form sends multipart; a bare field is the same request.
const form = new FormData();
form.append('primary_hex', PURPLE.toUpperCase());
const saved = await fetch(`${API}/tenants/current/branding`, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: form });
check('the owner saves a purple colour', saved.ok, String(saved.status));
me = (await http('GET', '/auth/me', { token })).json.data;
check('the session carries it as the business’s own choice', me.active_tenant?.branding?.sources?.primary_hex === 'tenant', JSON.stringify(me.active_tenant?.branding ?? null).slice(0, 160));

const pixel = (x, y) => {
  const raw = execFileSync(process.env.ADB ?? 'adb', ['exec-out', 'screencap'], { maxBuffer: 64 << 20 });
  const w = raw.readUInt32LE(0);
  const o = raw.length - w * raw.readUInt32LE(4) * 4 + (y * w + x) * 4;
  return [raw[o], raw[o + 1], raw[o + 2]];
};
const hex = (p) => `#${p.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const near = (p, h) => [1, 3, 5].every((i, k) => Math.abs(p[k] - parseInt(h.slice(i, i + 2), 16)) <= 6);

shell('cmd uimode night no');
reset();
clearLogcat();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(mobile.slice(3));
await sleep(61000); // the server's sixty seconds since apiSignIn's code
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
const code = await otpFor(mobile);
tap(byId('login-code', dump()));
type(code);
const r = await waitId('home-tiles', 30000);
await sleep(1500);
const at = [r.hit.x1 + 30, r.hit.y1 + 30];
const p = pixel(...at);
check('Home’s balance card is the business’s purple', near(p, PURPLE), `${hex(p)} at ${at}`);
if (SHOTS) shot('branding-home');

// Dark: the website writes ONE ramp whatever the theme, so the card keeps the
// business's purple while the page behind it turns dark.
tap((await waitId('tab-more', 10000)).hit);
tap((await scrollToId('more-me')).hit);
tap((await scrollToId('me-look')).hit && (await waitId('me-look-dark', 5000)).hit);
await sleep(1200);
shell('input keyevent KEYCODE_BACK');
await sleep(800);
tap((await waitId('tab-home', 10000)).hit);
const d = await waitId('home-tiles', 15000);
await sleep(1500);
const dp = pixel(d.hit.x1 + 30, d.hit.y1 + 30);
const bg = pixel(8, d.hit.y2 + 400);
const lum = (q) => 0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2];
check('in Dark, Home’s card is still the business’s purple', near(dp, PURPLE), hex(dp));
check('…on a dark page', lum(bg) < 60, hex(bg));
if (SHOTS) shot('branding-home-dark');
tap((await waitId('tab-more', 10000)).hit);
tap((await scrollToId('more-me')).hit);
tap((await scrollToId('me-look')).hit && (await waitId('me-look-light', 5000)).hit);
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('mobile branding');
