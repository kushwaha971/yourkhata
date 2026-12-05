#!/usr/bin/env node
/**
 * The cases chance cannot reach (P0 §4.3), on the emulator against the live API:
 *
 *  E1  no signal while the book is open — the list stays, the snackbar says
 *      so, and nothing signs the person out (catalogue: C3 "Something went
 *      wrong", C4 "no real offline");
 *  E2  the session is signed out from another device (Settings → Devices on
 *      the web) — the app's next request ends it, and it lands on sign-in,
 *      not on an error (owner, 18 Nov 2026: "the phone stayed signed in");
 *  E3  a double tap on Send code sends ONE code (catalogue C8, lost reply →
 *      double action);
 *  E4  a number typed with spaces and dashes is the same number.
 *
 *   node e2e/edges.mjs
 */
import {
  apiSignIn, byId, check, dump, finish, freshMobile, http, launch, markLog, otpFor, requestsSince, reset, shell,
  shot, sleep, swipe, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const signInApp = async (mobile, typed = mobile.slice(3)) => {
  reset();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(typed);
  markLog();
  tap(byId('login-send', dump()));
  await waitText('Enter the code', 15000);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump()));
  type(code);
  return (await waitId('screen-moneybook', 30000)).hit;
};

// E3 + E4 first: a fresh number, typed with spaces, Send tapped twice fast.
const m3 = freshMobile();
reset();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(`${m3.slice(3, 8)} ${m3.slice(8)}`);
markLog();
const send = byId('login-send', dump());
shell(`input tap ${(send.x1 + send.x2) >> 1} ${(send.y1 + send.y2) >> 1} && input tap ${(send.x1 + send.x2) >> 1} ${(send.y1 + send.y2) >> 1}`);
await waitText('Enter the code', 15000);
await sleep(1500);
const asks = requestsSince().filter((q) => q.path.includes('/auth/otp/request'));
check('E3 a double tap on Send code sends one code', asks.length === 1, `${asks.length} requests`);
check('E4 the spaced number reached the server as +91 and ten digits', /^\d{6}$/.test(await otpFor(m3)));

// E1 and E2 on a book with someone in it.
const m1 = freshMobile();
const token = await apiSignIn(m1);
const p = await http('POST', '/moneybook/people', { token, body: { name: 'Offline Test', mobile: '' }, key: `o-${m1}` });
await http('POST', `/moneybook/people/${p.json.data.id}/entries`, { token, key: `oe-${m1}`, body: { kind: 'gave', amount: '750', note: '' } });
await sleep(61000); // the resend gap for this number (H83)
check('signs in to the seeded book', await signInApp(m1));
await waitFor((n) => texts(n).includes('Offline Test'), { timeout: 10000 });

shell('svc wifi disable; svc data disable');
await sleep(1500);
// Pull from the top of the list (the tiles), not from a row a finger might press.
// ONE pull: a second one aborts the first and restarts its clock. On the
// emulator a connection opened moments before the network drops is held until
// the 30 s request limit (seen by hand: a cold one fails in 6 s), so wait past it.
swipe(540, 700, 540, 1900, 600);
let r = await waitId('snackbar', 45000);
check('E1 no signal: the snackbar says so', !!r.hit && texts(r.nodes).includes('No signal — showing saved data'), texts(r.nodes).join(' | ').slice(0, 200));
check('E1 …and the list is still on screen', texts(r.nodes).includes('Offline Test'));
check('E1 …and nobody was signed out', !byId('login-title', r.nodes));
shot('edges-E1-offline');
shell('svc wifi enable; svc data enable');
await sleep(4000);

// E2: sign the app's session out from "another device" — the API, as the Devices screen does.
const sessions = (await http('GET', '/auth/sessions', { token })).json.data ?? [];
const appSession = sessions.find((s) => s.device_label === 'Android app');
check('E2 the app\'s session is listed as "Android app" on Devices', !!appSession, sessions.map((s) => s.device_label).join(', '));
if (appSession) {
  const del = await http('DELETE', `/auth/sessions/${appSession.id}`, { token });
  check('E2 Devices → Sign out answers', del.status < 300, String(del.status));
  swipe(540, 950, 540, 1900, 600);
  r = await waitId('login-title', 20000);
  check('E2 the app\'s next request ends the session and shows sign-in', !!r.hit);
  shot('edges-E2-revoked');
}

finish('mobile edges');
