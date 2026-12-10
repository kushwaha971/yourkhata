/**
 * Your profile, on the emulator, against the live API: the website's App for
 * you (language, look, which business and app open after sign-in), your
 * businesses with your role in each, Signed-in devices and Sign out. Every
 * figure is read back from the server. Two businesses: a library (opens first)
 * and a shop.
 *
 *   node e2e/profile.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, screenSize, scrollToId, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];

const mobile = freshMobile();
let token = await apiSignIn(mobile);
let lastCodeAt = Date.now();
let lastCode = '';
// A business still in setup is resumed by the next create, so each is finished (step 4) before the next.
const make = async (key, body) => {
  const made = await http('POST', '/tenants', { token, key, body });
  const id = made.json.data?.tenant?.id;
  token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: id } })).json.data?.access_token ?? token;
  for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
  return id;
};
const shopId = await make(`s-${mobile}`, { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' });
const libId = await make(`l-${mobile}`, { name: 'Vidya Library', apps: ['library'], state_code: '23' });
check('seed: a shop and a library, two businesses', !!libId && !!shopId && libId !== shopId, `${shopId} ${libId}`);
const meOf = async () => (await http('GET', '/auth/me', { token })).json.data;
const libMembership = (await meOf()).tenants.find((x) => x.id === libId).membership_id;

const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};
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
  lastCode = code;
  tap(byId('login-code', dump()));
  type(code);
  return waitId('screen-library-home', 30000);
};
const openMe = async () => {
  tap((await waitId('greeting-person', 15000)).hit);
  return waitId('screen-my-profile', 10000);
};

for (const { size, density, hi } of SIZES) {
  // Each size starts with the library opening first, as the server says.
  await http('PATCH', `/memberships/${libMembership}`, { token, body: { is_default: true, primary_app: 'library' } });
  await http('PATCH', '/auth/me', { token, body: { locale: 'en' } });
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;
  // The API's own session is not the phone's: signing out on the phone leaves it valid, so no extra code is spent.
  let r = await signIn();
  check(`signs in to the library ${at}`, !!r.hit, '');
  await openMe();

  // Language, from here, is saved to the account; the app is rebuilt in it (Home), as More's language is.
  if (hi) {
    tap((await scrollToId('me-language-hi')).hit);
    r = await waitId('screen-library-home', 15000);
    check(`Hindi from Your profile is saved to the account ${at}`, (await meOf()).user?.locale === 'hi', (await meOf()).user?.locale);
    await openMe();
  }

  // Your businesses: names and roles as the server has them.
  const me = await meOf();
  r = await scrollToId('me-businesses');
  const n = dump();
  const shown = texts(n);
  const roleWord = { owner: hi ? 'मालिक' : 'Owner' };
  for (const row of me.tenants) check(`lists ${row.name} ${at}`, shown.includes(row.name), shown.slice(0, 30).join(' | '));
  check(`your role in each, from the server ${at}`, n.filter((x) => x.id === 'me-business-role').length === me.tenants.length, n.filter((x) => x.id === 'me-business-role').map((x) => x.text).join(', '));
  fits(`Your profile ${at}`, width);
  if (SHOTS) shot(`profile-${size}`);

  // Open when I sign in: the library now; pick the shop, read it back, then sign out and in.
  r = await scrollToId('me-opens');
  check(`"Open when I sign in" shows the library ${at}`, (r.hit?.desc ?? r.hit?.text ?? '').includes('Vidya Library') || texts(dump()).some((x) => x.includes('Vidya Library') && x.includes('·')), r.hit?.desc ?? '');
  tap(r.hit);
  const opt = await waitId(`me-opens-${shopId}|shop`, 8000);
  if (SHOTS) shot(`profile-opens-${size}`);
  tap(opt.hit);
  await waitFor(async () => true, { timeout: 500 }).catch(() => undefined);
  await sleep(2500);
  const after = (await meOf()).tenants.find((x) => x.id === shopId);
  check(`the server now opens Patel Hardware · shop first ${at}`, after?.is_default === true && after?.primary_app === 'shop', JSON.stringify(after));

  // Signed-in devices opens and comes back.
  tap((await scrollToId('me-devices')).hit);
  r = await waitId('screen-devices', 10000);
  check(`Signed-in devices opens ${at}`, !!r.hit, '');
  tap((await waitId('devices-back', 5000)).hit);
  await waitId('screen-my-profile', 8000);

  // Sign out from here, and back in: the shop opens now.
  tap((await scrollToId('me-sign-out')).hit);
  r = await waitId('login-mobile', 15000);
  check(`Sign out from Your profile goes to sign-in ${at}`, !!r.hit, '');
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  tap(byId('login-send', dump()));
  lastCodeAt = Date.now();
  await waitId('login-code', 20000);
  // The log still holds the last code for a moment: wait for the new one, or a stale code is typed (720 px run, 10 Dec).
  let code = await otpFor(mobile);
  for (let i = 0; i < 20 && code === lastCode; i += 1) { await sleep(500); code = await otpFor(mobile); }
  lastCode = code;
  tap(byId('login-code', dump()));
  type(code);
  r = await waitFor((nodes) => byId('screen-business-home', nodes) ?? byId('screen-library-home', nodes), { timeout: 30000 });
  shot(`profile-relogin-${size}`);
  check(`signing in again opens the shop, as chosen ${at}`, !!byId('screen-business-home', dump()), r ? '' : 'nothing');

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
}
await http('PATCH', '/auth/me', { token, body: { locale: 'en' } });
shell('wm size reset');
shell('wm density reset');
finish('mobile profile');
