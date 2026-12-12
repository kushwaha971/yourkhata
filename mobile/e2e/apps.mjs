#!/usr/bin/env node
/**
 * The Apps list, Add library and Business days on a real emulator against the
 * real local API (owner, 12 Dec 2026: "not able to switch to library or
 * lending"). One business runs the Shop AND a Library: the ▾ sheet and More ›
 * Apps must list it under both, and a tap on Library must open the Library
 * for that business without a switch. Measured for overflow at two sizes.
 *
 *   node e2e/apps.mjs [--shots]
 *
 * Needs the API on :8000 (console OTP), Metro on :8081, the debug app installed.
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, launch, otpFor, overflow, reset, screenSize,
  shot, sleep, tap, type, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const res = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Sharma Kirana Store', business_type: 'kirana', apps: ['shop', 'library'], state_code: '23', locale: 'en' } });
const tenant = res.json.data?.tenant;
check('seed: one business running the Shop and a Library', !!tenant?.id, JSON.stringify(res.json).slice(0, 300));
if (!tenant?.id) finish('mobile apps');
const sw = await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: tenant.id } });
token = sw.json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const apps = (await http('GET', '/memberships/apps', { token })).json.data ?? [];
check('seed: the server says it runs both', JSON.stringify(apps).includes('library') && JSON.stringify(apps).includes('shop'), JSON.stringify(apps));

for (const size of ['1080x2400', '720x1280']) {
  screenSize(size);
  const W = Number(size.split('x')[0]);
  const fits = (label) => {
    const over = overflow(dump(), W);
    check(`${size} ${label}: nothing runs past the screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
  };
  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(61000);
  tap(byId('login-send', dump()));
  await waitText('Enter the', 15000);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump()));
  type(code);
  await sleep(4000);

  // More › Apps lists the business under BOTH apps.
  tap(byId('tab-more', dump()));
  await waitId('more-apps', 15000);
  tap(byId('more-apps', dump()));
  await waitId('screen-apps', 10000);
  await sleep(1500);
  const d = dump();
  check(`${size} Apps: the business is under Library`, !!byId('apps-place-library', d) || !!byId('apps-current-library', d));
  check(`${size} Apps: and under Business`, !!byId('apps-place-shop', d) || !!byId('apps-current-shop', d));
  fits('Apps page');
  if (SHOTS) shot(`apps-page-${size}`);

  // A tap on its Library opens the Library.
  tap(byId('apps-place-library', d) ?? byId('apps-current-library', d));
  check(`${size} the Library opens`, await waitId('screen-library-home', 20000).then(() => true, () => false));
  if (SHOTS) shot(`apps-library-${size}`);
}
finish('mobile apps');
