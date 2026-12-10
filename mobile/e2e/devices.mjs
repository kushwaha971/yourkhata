/**
 * Signed-in devices, against the live API — "using the website and the phone
 * together". The seed's own sign-in ("e2e seed") stands for the website.
 *
 *  1. The phone lists both, this one marked, each captioned as dev's
 *     deviceCaption: last used with date AND time, the masked IP, the business.
 *  2. The phone logs the website out: the website's token stops working, the
 *     phone keeps going.
 *  3. The website (signed in again) logs the phone out: the phone's next
 *     request lands on the sign-in screen, and the website keeps going.
 *
 *   node e2e/devices.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog, otpFor,
  overflow, reset, screenSize, scrollToId, shell, shot, sleep, swipe, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const API = process.env.MOBILE_API ?? 'http://127.0.0.1:8000/api/v1';
/** A raw read, no refresh behind it: a revoked session must answer 401 as it stands. */
const meStatus = async (token) =>
  (await fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${token}`, 'X-Client': 'api' } })).status;

const mobile = freshMobile();
let web = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token: web, key: `t-${mobile}`, body: { name: 'Vidya Library', apps: ['library'], state_code: '23' } });
web = (await http('POST', '/auth/switch-tenant', { token: web, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? web;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token: web, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token: web })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token: web, body: { is_default: true, primary_app: 'library' } });

shell('wm size reset');
shell('wm density reset');
reset();
clearLogcat();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(mobile.slice(3));
await sleep(61000);
markLog(); // only the code sent from here on: the seed's own code is still in the log
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
tap(byId('login-code', dump()));
type(await otpFor(mobile));
await waitId('screen-library-home', 30000);

tap((await waitId('greeting-person', 15000)).hit);
await waitId('screen-my-profile', 10000);
tap((await scrollToId('me-devices')).hit);
let r = await waitFor((n) => n.filter((x) => x.id === 'device-row').length >= 2, { timeout: 15000 });
// The seed's switch to its new business is a sign-in of its own (no browser: "Unknown device"), so count, don't assume.
const before = dump().filter((x) => x.id === 'device-row').length;
check('both devices are listed', !!r.hit, texts(dump()).join(' | '));
let t = texts(dump());
check('this phone is marked "This device"', t.includes('This device'));
check('the website is listed by its name', t.includes('e2e seed'));
const caption = t.find((x) => /^Last used /.test(x)) ?? '';
check('caption has date and time, as the website', /^Last used .+, \d{1,2}:\d\d (am|pm)/.test(caption), caption);
check('caption ends with the business', t.some((x) => /^Last used .* · Vidya Library$/.test(x)), t.filter((x) => x.startsWith('Last used')).join(' | '));
const { w } = screenSize();
check('nothing runs off the screen', overflow(dump(), w).length === 0);
shot('devices-two');

// The phone logs the website out.
tap((await waitText("e2e seed", 5000)).hit);
tap((await waitId('device-logout', 5000)).hit);
tap((await waitId('device-logout-confirm', 5000)).hit);
r = await waitFor((n) => !texts(n).includes('e2e seed') && n.filter((x) => x.id === 'device-row').length === before - 1, { timeout: 15000 });
check('the website is gone from the list', !!r.hit, texts(dump()).join(' | '));
check('the website is signed out (401)', (await meStatus(web)) === 401);
shot('devices-one');
swipe(w / 2, 600, w / 2, 1500, 400);
await sleep(3000);
check('the phone is still signed in', !!byId('screen-devices', dump()) && !byId('login-mobile', dump()));

// The website signs in again and logs the phone out.
await sleep(61000);
web = await apiSignIn(mobile);
check('the website is signed in again', (await meStatus(web)) === 200);
const list = (await http('GET', '/auth/sessions', { token: web })).json.data ?? [];
const phone = list.find((s) => !s.is_current && s.device_label === 'Android app');
check('the website sees the phone', !!phone, JSON.stringify(list.map((s) => s.device_label)));
check('the website logs the phone out', (await http('DELETE', `/auth/sessions/${phone?.id}`, { token: web })).status === 204);
swipe(w / 2, 600, w / 2, 1500, 400); // the phone's next request
r = await waitId('login-mobile', 20000);
check('the phone lands on sign-in', !!r.hit, texts(dump()).slice(0, 6).join(' | '));
shot('devices-phone-signed-out');
check('the website keeps going', (await meStatus(web)) === 200);

const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('devices');
