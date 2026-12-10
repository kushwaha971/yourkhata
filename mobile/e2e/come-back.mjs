/**
 * Coming back to the app, against the live API: the website reads the session
 * again when its tab comes back after five idle minutes (SessionBootstrap).
 * The business is renamed on the server while the phone is in the background;
 * after five minutes away the phone shows the new name without a tap, and
 * after a short absence it does not ask (one request, not one per glance).
 *
 *   node e2e/come-back.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, key, launch, otpFor,
  reset, shell, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Vidya Library', apps: ['library'], state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'library' } });

shell('wm size reset');
shell('wm density reset');
reset();
clearLogcat();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(mobile.slice(3));
await sleep(61000);
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
tap(byId('login-code', dump()));
type(await otpFor(mobile));
await waitId('screen-library-home', 30000);
check('Home shows Vidya Library', texts(dump()).includes('Vidya Library'));

const rename = async (name) => http('PATCH', '/tenants/current', { token, body: { name } });
const away = async (ms) => {
  key(3); // Home: the app goes to the background
  await sleep(ms);
  launch(); // back to the front, as a tap on its icon
  await waitId('screen-library-home', 15000);
};

// A short look away: nothing is asked, so the old name stays (as the website, which waits five minutes).
check('renamed on the server (the website)', (await rename('Vidya Reading Room')).status === 200);
await away(20_000);
await sleep(3000);
check('back after 20 s: the session is not read again', texts(dump()).includes('Vidya Library') && !texts(dump()).includes('Vidya Reading Room'), texts(dump()).slice(0, 8).join(' | '));

// Five minutes away: the session is read again and the new name shows, with no tap.
await away(5 * 60_000 + 15_000);
const r = await waitFor((n) => texts(n).includes('Vidya Reading Room'), { timeout: 15000 });
check('back after five minutes: the new name shows without a tap', !!r.hit, texts(dump()).slice(0, 8).join(' | '));
check('no line on Home still says the old name', !texts(dump()).some((x) => x.includes('Vidya Library')), texts(dump()).slice(0, 8).join(' | '));

const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('come back');
