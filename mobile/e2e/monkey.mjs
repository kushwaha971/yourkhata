#!/usr/bin/env node
/**
 * The distracted-user monkey for the app (P0 standard §4.2), on the emulator:
 * seeded, so a failure replays exactly; 3 seeds × 2 screen sizes × 300 steps
 * by default.
 *
 * Each step is one of: tap a random control, type junk (digits, letters,
 * limits — ASCII only, which is all `adb input text` can send; Hindi and emoji
 * are covered by the unit suite), Android Back, leave for the home screen and
 * come back, kill and reopen, scroll, pull to refresh, arrow keys.
 *
 * It fails on: the app's process dying; a JS error or red screen in logcat;
 * any API 5xx; a request loop (the same request more than 8 times in one
 * step); being signed out mid-walk; and — the check the standard insists
 * on — its DATA CHECK never having run
 * with the book on screen: whenever the list is showing, the To get figure on
 * screen is compared with the API's.
 *
 *   node e2e/monkey.mjs [--seeds=1,2,3] [--sizes=1080x2400,720x1280] [--steps=300]
 */
import {
  apiSignIn, appPid, back, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, key, launch, markLog,
  otpFor, requestsSince, reset, rupees, screenSize, shell, shot, sleep, swipe, tap, texts, type, waitId, waitText,
} from './lib.mjs';

const arg = (name, fallback) => new RegExp(`--${name}=([^ ]+)`).exec(process.argv.join(' '))?.[1] ?? fallback;
const SEEDS = arg('seeds', '1,2,3').split(',').map(Number);
const SIZES = arg('sizes', '1080x2400,720x1280').split(',');
const STEPS = Number(arg('steps', '300'));

/** mulberry32 — a seeded generator, so a seed replays the same walk. */
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const JUNK = ['9876543210', '0000000000', '12', 'abc', '999999999999999', '-1', '1.5', 'Ramesh', 'x%sy', '123456', '      '];

// One seeded book for every run: the data check needs figures to compare.
const mobile = freshMobile();
// `let`: the access token expires during a long walk, and the data check signs in again.
let token = await apiSignIn(mobile);
for (let i = 0; i < 12; i++) {
  const res = await http('POST', '/moneybook/people', { token, body: { name: `Monkey ${i + 1}`, mobile: '' }, key: `m-${mobile}-${i}` });
  if (i % 2 === 0)
    await http('POST', `/moneybook/people/${res.json.data.id}/entries`, {
      token,
      key: `me-${mobile}-${i}`,
      body: { kind: i % 4 === 0 ? 'gave' : 'got', amount: String(100 * (i + 1)), note: '' },
    });
}
let lastCodeAt = Date.now();

/** Sign the app in as the seeded book — the walk starts on the list. */
const signIn = async () => {
  reset();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  // The server's resend gap applies to every request for this number (H83).
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  markLog();
  tap(byId('login-send', dump()));
  lastCodeAt = Date.now();
  await waitText('Enter the code', 15000);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump()));
  type(code);
  return !!(await waitId('screen-moneybook', 30000)).hit;
};

for (const size of SIZES) {
  shell(`wm size ${size}`);
  const { w: W, h: H } = screenSize();
  for (const seed of SEEDS) {
    const label = `seed ${seed} @ ${size}`;
    const random = rng(seed);
    const pick = (list) => list[Math.floor(random() * list.length)];
    check(`${label}: signs in to start`, await signIn());
    clearLogcat();
    markLog();
    let dataChecks = 0;
    let dataWrong = [];
    let died = '';
    let loops = [];
    // Tapping More's own Sign out is the monkey's doing, not a lost session.
    let tappedSignOut = false;

    for (let step = 0; step < STEPS; step++) {
      const nodes = dump();
      const roll = random();
      try {
        if (roll < 0.55) {
          const clickable = nodes.filter((n) => n.clickable && n.x2 > n.x1 && n.y2 > n.y1);
          if (clickable.length) {
            const target = pick(clickable);
            tappedSignOut = target.id === 'more-sign-out';
            tap(target);
          }
        } else if (roll < 0.65) {
          const field = nodes.find((n) => n.cls.endsWith('EditText'));
          if (field) {
            tap(field);
            type(pick(JUNK));
          }
        } else if (roll < 0.73) back();
        else if (roll < 0.78) {
          key(3); // home
          await sleep(500);
          launch();
        } else if (roll < 0.8) {
          shell('am force-stop in.yourkhata.app');
          launch();
          await sleep(1500);
        } else if (roll < 0.92) swipe(W / 2, H * 0.75, W / 2, H * 0.25, 250);
        else if (roll < 0.97) swipe(W / 2, H * 0.3, W / 2, H * 0.8, 500);
        else key(random() < 0.5 ? 19 : 20);
      } catch (e) {
        died = `step ${step}: adb ${e.message.split('\n')[0]}`;
      }
      await sleep(250);

      if (!appPid()) {
        // Home and back leave it running; only a crash leaves no process.
        await sleep(1500);
        if (!appPid()) launch();
      }

      // Request loops and 5xx, per step.
      const reqs = requestsSince();
      markLog();
      const counts = new Map();
      for (const q of reqs) counts.set(q.path, (counts.get(q.path) ?? 0) + 1);
      for (const [path, n] of counts) if (n > 8) loops.push(`step ${step}: ${path} ×${n}`);
      const fivexx = reqs.filter((q) => q.status >= 500);
      if (fivexx.length) died ||= `step ${step}: ${fivexx[0].status} ${fivexx[0].path}`;

      // The data check: the figure on screen is the server's.
      const now = dump();
      if (byId('moneybook-totals', now) && !byId('action-sheet', now)) {
        let res = await http('GET', '/moneybook/people?page_size=1', { token });
        if (res.status === 401) {
          token = await apiSignIn(mobile);
          res = await http('GET', '/moneybook/people?page_size=1', { token });
        }
        const meta = res.json.meta;
        if (!meta) {
          dataWrong.push(`step ${step}: the data check's own API read answered ${res.status}`);
          continue;
        }
        dataChecks++;
        if (!texts(now).includes(rupees(meta.totals.to_get))) dataWrong.push(`step ${step}: ${rupees(meta.totals.to_get)} not on screen`);
      }
      // A signed-out screen mid-walk is a lost session: sign back in and say so.
      if (byId('login-title', now) && step < STEPS - 1) {
        if (!tappedSignOut) dataWrong.push(`step ${step}: signed out`);
        tappedSignOut = false;
        await signIn();
        markLog();
      }
      if (died) break;
    }

    const errors = jsErrors();
    check(`${label}: no crash, JS error or 5xx`, !died && errors.length === 0, died || errors.slice(0, 2).join(' | '));
    check(`${label}: no request loop`, loops.length === 0, loops.slice(0, 3).join('; '));
    check(`${label}: the data check ran with the book on screen`, dataChecks >= 5, `${dataChecks} checks`);
    check(`${label}: the figure on screen was always the server's`, dataWrong.length === 0, dataWrong.slice(0, 3).join('; '));
    if (died || dataWrong.length) shot(`monkey-fail-${seed}-${size}`);
  }
}
shell('wm size reset');
finish('mobile monkey');
