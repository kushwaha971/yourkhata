#!/usr/bin/env node
/**
 * The mobile journey, on a real emulator against the real local API (console
 * OTP provider): sign in by number and six-digit code, land where the web's
 * entryRoute says, and read the Money Book list — checked against the API, not
 * against the app's own idea of itself.
 *
 *   node e2e/journey.mjs [--shots] [--size=1080x2400|720x1280]
 *
 * Needs: the API on :8000 started with UB_OTP_PROVIDER=console and its log at
 * $MOBILE_API_LOG; Metro on :8081; the debug app installed on the emulator.
 */
import {
  apiSignIn, back, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch,
  deviceNow, key, keyboardShown, markLog, readyAt, otpFor, overflow, requestsSince, reset, rupees, screenSize, shell, shot, sleep, stop, swipe, tap, texts,
  type, waitFor, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const size = /--size=(\d+x\d+)/.exec(process.argv.join(' '))?.[1];
const tag = size ?? 'default';
const snap = (name) => SHOTS && shot(`${tag}-${name}`);

// A real 720x1280 phone is 360x640 points (density 320). Changing only the
// size kept the emulator's density and drew a 274x487-point phone no one owns.
const DENSITY = { '720x1280': 320 };
if (size) {
  shell(`wm size ${size}`);
  if (DENSITY[size]) shell(`wm density ${DENSITY[size]}`);
}
const { w: W } = screenSize();

const people = (rows) => rows.filter((n) => n.id === 'moneybook-person-row');
const fits = (label) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};

// ── Seed a book the second sign-in will read: 30 people, a mix of sides ─────
const seeded = freshMobile();
const seedToken = await apiSignIn(seeded);
const NAMES = ['Ramesh Kumar', 'Sita Devi', 'Mohan Lal', 'Geeta Sharma', 'Arjun Singh', 'Priya Verma'];
for (let i = 0; i < 30; i++) {
  const name = `${NAMES[i % NAMES.length]} ${i + 1}`;
  const res = await http('POST', '/moneybook/people', { token: seedToken, body: { name, mobile: '' }, key: `p-${seeded}-${i}` });
  const id = res.json.data?.id;
  if (i % 3 !== 2) {
    await http('POST', `/moneybook/people/${id}/entries`, {
      token: seedToken,
      key: `e-${seeded}-${i}`,
      body: { kind: i % 3 === 0 ? 'gave' : 'got', amount: String(150 * (i + 1) + (i % 2 ? 0.5 : 0)), note: i === 0 ? 'Rent share' : '' },
    });
  }
}
const seededTotals = (await http('GET', '/moneybook/people?page_size=25', { token: seedToken })).json.meta;
check('seed: the API holds the 30 people', seededTotals.total === 30, `total=${seededTotals.total}`);

// ── 1. A first-time number: the sign-in screen and its refusals ─────────────
const first = freshMobile();
reset();
clearLogcat();
launch();
let r = await waitId('login-title', 60000);
check('opens on sign-in with no session', !!r.hit);
check('the heading is the web\'s', !!byText('Enter your mobile number', r.nodes));
check('nowhere says "sign up" or "create account"', !texts(r.nodes).some((t) => /sign up|create account/i.test(t)));
snap('01-login');
fits('sign-in');

markLog();
tap(byId('login-mobile', r.nodes));
type('12345');
tap(byId('login-send', dump()));
r = await waitText('Enter a 10-digit Indian mobile number.', 5000);
check('a short number is refused on the phone, with the web\'s words', !!r.hit);
check('…and nothing was sent to the server', !requestsSince().some((q) => q.path.includes('/auth/otp/request')));
snap('02-login-refused');

tap(byId('login-mobile', dump()));
key67(8);
type(first.slice(3));
markLog();
tap(byId('login-send', dump()));
const firstAskedAt = Date.now();
r = await waitId('login-code', 15000);
check('a good number moves to the code step', !!r.hit);
// On a small phone the keyboard leaves room for the code boxes and their
// buttons only, so the "sent to" line is read with the keyboard closed.
if (keyboardShown()) key(4);
r = await waitText('Enter the code', 5000);
check('the code step names the number, spaced as the web spaces it', texts(r.nodes).some((t) => t.includes(`+91 ${first.slice(3, 8)} ${first.slice(8)}`)));
check('Resend waits for the server\'s sixty seconds', !!byId('login-resend-in', r.nodes));
await otpFor(first);
snap('03-code');
fits('code step');

// Android's back on the code step returns to the number, without a new code.
back();
r = await waitId('login-mobile', 5000);
check('Android back on the code step returns to the number', !!r.hit);
// Re-asking inside sixty seconds would be refused (H83): the code above stays the one to type.
// The challenge is still the server's, but the screen forgot it — so ask again after the gap.

// ── 2. Wrong code then right code, in ONE challenge ─────────────────────────
// Restart the flow for the same number once the resend gap has passed.
await sleep(Math.max(0, 61000 - (Date.now() - firstAskedAt)));
r = { nodes: dump() };
tap(byId('login-mobile', r.nodes));
key67(14);
type(first.slice(3));
markLog();
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
const code2 = await otpFor(first);
check('a resend after the gap sends a fresh code', /^\d{6}$/.test(code2));
const wrong = code2 === '000000' ? '111111' : '000000';
tap(byId('login-code', dump()));
type(wrong);
r = await waitText(/Wrong code\. \d tr(y|ies) left\./, 10000);
check('a wrong code says how many tries are left', !!r.hit, r.hit?.text);
check('…and empties the cells for the next try', (byId('login-code', r.nodes)?.text ?? '') === '', byId('login-code', r.nodes)?.text);
snap('04-wrong-code');

markLog();
tap(byId('login-code', dump()));
type(code2);
// Timed on the PHONE's clock, from the last digit to the app's own `[ready]`
// line: a uiautomator dump takes ~2.5 s, so polling the screen would time the
// harness. The screen is then read once, untimed, for what it says.
const t0 = deviceNow();
const ready = await readyAt('moneybook');
const took = ready ? ready - t0 : Infinity;
r = await waitText('Your Money Book is empty', 20000);
check('the right code signs in and lands on Money Book (no business starred)', !!byId('screen-moneybook', r.nodes));
check('a new person sees the first-use state, not an error', !!r.hit);
check(`…ready in ${took} ms (budget 5000)`, took < 5000);
const reqs = requestsSince();
check('the code went in the ONE challenge as six digits', reqs.filter((q) => q.path.includes('/auth/otp/verify')).length === 1);
check('one list request for one screen', reqs.filter((q) => q.path.startsWith('/api/v1/moneybook/people')).length === 1, JSON.stringify(reqs.map((q) => q.path)));
check('no request answered 5xx', !reqs.some((q) => q.status >= 500));
snap('05-empty-book');
fits('empty book');

// A session survives the app being killed and opened again (Keychain).
stop();
launch();
r = await waitId('screen-moneybook', 30000);
check('killed and reopened, it is still signed in', !!r.hit && !byId('login-title', r.nodes));

// ── 3. The seeded book: figures, rows, search, filters, paging ─────────────
reset();
launch();
await waitId('login-mobile', 180000);
tap(byId('login-mobile', dump()));
type(seeded.slice(3));
markLog();
tap(byId('login-send', dump()));
await waitText('Enter the code', 15000);
const seedCode = await otpFor(seeded);
markLog();
tap(byId('login-code', dump()));
type(seedCode);
r = await waitFor((n) => people(n).length > 3, { timeout: 30000 });
check('the seeded book shows its people', !!r.hit, `${people(r.nodes).length} rows`);
const apiPage = (await http('GET', '/moneybook/people?page=1&page_size=25&sort=last_entry', { token: seedToken })).json;
const screenText = texts(r.nodes);
check('To get on screen is the API\'s total', screenText.includes(rupees(apiPage.meta.totals.to_get)), rupees(apiPage.meta.totals.to_get));
check('To give on screen is the API\'s total', screenText.includes(rupees(apiPage.meta.totals.to_give)), rupees(apiPage.meta.totals.to_give));
const firstApi = apiPage.data[0];
check('the first row is the API\'s first row', screenText.includes(firstApi.name), firstApi.name);
snap('06-book');
fits('book');

// Every visible row's amount reads back from the API, by name.
const byName = new Map(apiPage.data.map((p) => [p.name, p]));
let rowsChecked = 0;
let rowsWrong = [];
// A row the screen edge cuts is clipped to what shows, so its amount may be
// off screen: read only rows at full height, never a half-visible one.
const fullHeight = Math.max(...people(r.nodes).map((n) => n.y2 - n.y1));
for (const row of people(r.nodes).filter((n) => n.y2 - n.y1 >= fullHeight - 4)) {
  const inside = r.nodes.filter((n) => n.y1 >= row.y1 && n.y2 <= row.y2 && n.text);
  const name = inside.find((n) => byName.has(n.text))?.text;
  if (!name) continue;
  const bal = Number(byName.get(name).balance);
  const want = bal === 0 ? 'Settled' : rupees(bal);
  rowsChecked++;
  if (!inside.some((n) => n.text === want)) rowsWrong.push(`${name}: want ${want}`);
}
check(`each visible row's amount is the API's (${rowsChecked} rows read back)`, rowsChecked >= 2 && rowsWrong.length === 0, rowsWrong.join('; '));

// Search: one request for one settled query (§6), and the server filters.
markLog();
tap(byId('moneybook-search', dump()));
type('Geeta');
r = await waitFor((n) => people(n).length > 0 && texts(n).every((t) => !/^(Ramesh|Sita|Mohan|Arjun|Priya) /.test(t)), { timeout: 8000 });
await sleep(800);
const searches = requestsSince().filter((q) => q.path.includes('/moneybook/people') && q.path.includes('q='));
check('search filters to the people who match', !!r.hit);
// adb types each letter as its own key event, and on a loaded emulator the
// gaps run past any sensible debounce — so "exactly one request" would time
// adb. What a person needs: fewer requests than letters (no request per
// keystroke) and the LAST one is the whole word, which is what the screen shows.
check(
  'search is debounced: fewer requests than letters, the last is the whole word',
  searches.length >= 1 && searches.length < 'Geeta'.length && searches.at(-1).path.includes('q=Geeta&'),
  searches.map((q) => q.path).join(' ')
);
snap('07-search');
key67(10);
// Close the keyboard with Back: Escape left it up on a 360x640 phone and later flings typed into search.
if (keyboardShown()) key(4);
await sleep(800);

// Filters (Components v2, item 3): the Filter button in the search pill opens
// one sheet holding Show and Sort by — asserted on the NETWORK (PTY-02's lesson).
const filterSheet = async () => {
  tap((await waitId('moneybook-filter', 8000)).hit);
  return waitId('action-sheet', 5000);
};
markLog();
r = await filterSheet();
check('Filter opens the bottom sheet', !!r.hit);
snap('08b-filter');
tap(byId('moneybook-filters-give', r.nodes));
await sleep(1500);
check('To give asks the server for balance=give', requestsSince().some((q) => q.path.includes('balance=give')));
r = await waitFor((n) => people(n).length > 0, { timeout: 8000 });
// Only inside the rows: the To get / To give tiles above the list keep the whole book's totals.
const rowWords = people(r.nodes).flatMap((row) => r.nodes.filter((n) => n.y1 >= row.y1 && n.y2 <= row.y2 && (n.text === 'To get' || n.text === 'To give')).map((n) => n.text));
check('every row left is To give', rowWords.length > 0 && rowWords.every((t) => t === 'To give'), rowWords.join(','));
check('the Filter button counts one filter on', texts(r.nodes).some((x) => x === '1'), texts(r.nodes).join(' | ').slice(0, 200));
snap('08-filtered');
markLog();
r = await filterSheet();
tap(byId('sort-name', r.nodes));
await sleep(1500);
check('choosing Name asks the server for sort=name', requestsSince().some((q) => q.path.includes('sort=name')));
// Back to all, by last entry.
r = await filterSheet();
tap(byId('moneybook-filters-all', r.nodes));
await sleep(800);
r = await filterSheet();
tap(byId('sort-last_entry', r.nodes));
await sleep(1500);

// Paging: scroll to the end and the next page is asked for, once.
markLog();
// A shorter screen holds fewer rows per fling, so fling until page 2 is asked
// for (or twelve flings), then wait for any duplicate to show itself.
for (let i = 0; i < 12 && !requestsSince().some((q) => q.path.includes('page=2')); i++) {
  swipe(W / 2, 1600 * (W / 1080), W / 2, 400 * (W / 1080), 250);
  await sleep(300);
}
await sleep(2500);
const pages = requestsSince().filter((q) => q.path.includes('page=2'));
check('scrolling to the end asks for page 2, once', pages.length === 1, `${pages.length} requests`);
r = await waitFor((n) => texts(n).some((t) => /Ramesh Kumar 25|Priya Verma 30|Ramesh Kumar 1$/.test(t)), { timeout: 5000 });
snap('09-end-of-list');

// Pull to refresh asks again.
// Fling back up until the totals header is on screen: a pull mid-list just scrolls.
// The header is fixed above the list now, so fling the LIST back to its top, then pull from the list's top.
for (let i = 0; i < 8; i++) swipe(W / 2, 1000 * (W / 1080), W / 2, 2000 * (W / 1080), 120);
markLog();
swipe(W / 2, 900 * (W / 1080), W / 2, 1900 * (W / 1080), 600);
await sleep(2000);
check('pull to refresh asks the server again', requestsSince().some((q) => q.path.includes('/moneybook/people') && q.path.includes('page=1')));

// ── A person: open, write You got ₹500 on the canvas's number pad, read it back ─
const target = (await http('GET', '/moneybook/people?page=1&page_size=25&sort=last_entry', { token: seedToken })).json.data[0];
// Let the refresh above finish: a press while the list re-renders is dropped, as it would be for a person.
await sleep(2500);
for (let i = 0; i < 3; i++) {
  // The flings and the pull above leave the list settling: tap only once the
  // row is where two reads in a row say it is, or the tap lands on a stale spot.
  let at = null;
  for (let j = 0; j < 10; j++) {
    const now = byText(target.name, dump());
    if (now && at && now.y1 === at.y1) break;
    at = now;
    await sleep(500);
  }
  r = { hit: at };
  tap(r.hit);
  r = await waitId('screen-person', 5000);
  if (r.hit) break;
}
check('a row opens the person\'s page', !!r.hit);
check('the person\'s page shows the API\'s balance', texts(r.nodes).includes(rupees(target.balance)), rupees(target.balance));
snap('10-person');
fits('person');
tap(byId('person-got', r.nodes));
r = await waitId('screen-entry', 5000);
for (const k of ['5', '0', '0']) tap(byId(`key-${k}`, r.nodes));
await sleep(500);
check('the pad typed ₹500', (byId('entry-amount', dump())?.text ?? '') === '₹500', byId('entry-amount', dump())?.text);
snap('11-entry');
fits('entry');
markLog();
tap(byId('entry-save', dump()));
r = await waitId('screen-person', 10000);
await sleep(800);
const after = (await http('GET', `/moneybook/people/${target.id}`, { token: seedToken })).json.data;
check('saving posted one entry', requestsSince().filter((q) => q.path.includes('/entries') && q.method === 'POST').length === 1);
check('the server\'s balance moved by ₹500', Math.abs(Number(after.balance) - (Number(target.balance) - 500)) < 0.001, `${target.balance} → ${after.balance}`);
check('the page shows the new balance', texts(dump()).includes(rupees(after.balance)), rupees(after.balance));
snap('12-saved');
back();
await waitId('screen-moneybook', 8000);

// ── Add person, then every tab ──────────────────────────────────────────────
tap(byId('moneybook-add', dump()));
r = await waitId('add-name', 5000);
type('Kishan Lal');
markLog();
tap(byId('add-save', dump()));
r = await waitId('screen-person', 10000);
check('Add person saves and opens the new person', !!r.hit && texts(r.nodes).includes('Kishan Lal'));
back();
for (const [tab, screen] of [['reminders', 'screen-reminders'], ['report', 'screen-report'], ['oldDues', 'screen-old-dues'], ['more', 'screen-more'], ['people', 'screen-moneybook']]) {
  tap(byId(`tab-${tab}`, dump()));
  r = await waitId(screen, 8000);
  check(`the ${tab} tab opens`, !!r.hit);
  snap(`13-${tab}`);
  fits(tab);
}

// ── Health ──────────────────────────────────────────────────────────────────
const errors = jsErrors();
check('no JS error or crash in logcat for the whole journey', errors.length === 0, errors.slice(0, 3).join(' | '));

if (size) {
  shell('wm size reset');
  shell('wm density reset');
}
finish(`mobile journey (${tag})`);

/** Clear a text box: move to the end and delete N characters. */
function key67(n) {
  shell(`input keyevent 123 ${'67 '.repeat(n)}`);
}
