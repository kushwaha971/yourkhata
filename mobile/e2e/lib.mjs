/**
 * The mobile e2e toolkit: drive the REAL app on an Android emulator through
 * `adb` and read the REAL API — no Detox, no Appium (ADR-021: a dependency
 * for what `adb shell input` and `uiautomator dump` already do).
 *
 * A React Native `testID` is the node's `resource-id` on Android, so a check
 * finds a control the same way a unit test does. Every check here asserts
 * what the merchant gets — text on screen, a request in the API log, a
 * figure read back from the API — never only that a control exists.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readSync, fstatSync, closeSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

export const PKG = 'in.yourkhata.app';
export const API = process.env.MOBILE_API ?? 'http://127.0.0.1:8000/api/v1';
export const API_LOG = process.env.MOBILE_API_LOG ?? join(tmpdir(), 'mobile-e2e', 'api.log');
export const SHOTS = process.env.MOBILE_SHOTS ?? '/tmp/e2e-shots/mobile';
const ADB = process.env.ADB ?? join(homedir(), 'Library/Android/sdk/platform-tools/adb');

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8', maxBuffer: 32 << 20 });
export const shell = (cmd) => adb('shell', cmd);

// ── results ──────────────────────────────────────────────────────────────────
const results = [];
export const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  return !!ok;
};
export const finish = (label) => {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${label}: ${results.length - failed.length}/${results.length} passed`);
  for (const f of failed) console.log(`  FAIL ${f.name}${f.detail ? ` — ${f.detail}` : ''}`);
  process.exit(failed.length ? 1 : 0);
};

// ── the screen ───────────────────────────────────────────────────────────────
const ATTR = /(\S+?)="([^"]*)"/g;
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#10;/g, '\n').replace(/&amp;/g, '&');

/** Every node on screen: id (testID), text, desc, clickable, bounds. */
export const dump = () => {
  const nodes = readNodes();
  // A debug build's own toast ("Open debugger to view warnings.") is not the
  // app's: the no-signal edge case drops the bundler's socket, React Native
  // warns, and the toast then sits over the bottom buttons of later screens.
  // Close it and read again, so a check never fails for the harness's reason.
  const toast = nodes.find((n) => /Open debugger to view (warnings|errors)/.test(n.text));
  if (!toast) return nodes;
  const row = nodes.filter((n) => n.y1 <= toast.y1 + 4 && n.y2 >= toast.y2 - 4 && n.x1 > toast.x2 && n.clickable).pop();
  shell(`input tap ${row ? Math.round((row.x1 + row.x2) / 2) : toast.x2 + 260} ${Math.round((toast.y1 + toast.y2) / 2)}`);
  return readNodes();
};

const readNodes = () => {
  let xml = '';
  for (let i = 0; i < 4 && !xml.includes('<hierarchy'); i++) {
    try {
      xml = adb('exec-out', 'uiautomator', 'dump', '/dev/tty');
    } catch {
      xml = '';
    }
  }
  const nodes = [];
  for (const m of xml.matchAll(/<node ([^>]*?)\/?>/g)) {
    const a = {};
    for (const [, k, v] of m[1].matchAll(ATTR)) a[k] = decode(v);
    const b = /\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(a.bounds ?? '') ?? [];
    nodes.push({
      id: (a['resource-id'] ?? '').replace(/^.*:id\//, ''),
      text: a.text ?? '',
      desc: a['content-desc'] ?? '',
      cls: a.class ?? '',
      clickable: a.clickable === 'true',
      x1: +b[1], y1: +b[2], x2: +b[3], y2: +b[4],
    });
  }
  return nodes;
};

export const texts = (nodes = dump()) => nodes.map((n) => n.text || n.desc).filter(Boolean);
export const byId = (id, nodes = dump()) => nodes.find((n) => n.id === id);
export const byText = (text, nodes = dump()) =>
  nodes.find((n) => n.text === text || n.desc === text || (text instanceof RegExp && (text.test(n.text) || text.test(n.desc))));

export const waitFor = async (pred, { timeout = 15000, every = 400 } = {}) => {
  const end = Date.now() + timeout;
  let nodes = [];
  while (Date.now() < end) {
    nodes = dump();
    const hit = pred(nodes);
    if (hit) return { hit, nodes };
    await sleep(every);
  }
  return { hit: null, nodes };
};
export const waitId = (id, timeout) => waitFor((n) => byId(id, n), { timeout });
export const waitText = (text, timeout) => waitFor((n) => byText(text, n), { timeout });

const centre = (n) => [Math.round((n.x1 + n.x2) / 2), Math.round((n.y1 + n.y2) / 2)];
export const tap = (node) => shell(`input tap ${centre(node).join(' ')}`);
export const tapXY = (x, y) => shell(`input tap ${x} ${y}`);
/** `adb input text` takes ASCII only; spaces are %s. */
export const type = (text) => shell(`input text '${String(text).replace(/ /g, '%s').replace(/'/g, '')}'`);
export const key = (code) => shell(`input keyevent ${code}`);
/** Is the on-screen keyboard up? */
export const keyboardShown = () => /mInputShown=true/.test(shell('dumpsys input_method'));
/**
 * Android's back as a person presses it: with the keyboard up, the first
 * press only closes the keyboard, so press again to actually go back.
 */
export const back = () => {
  if (keyboardShown()) key(4);
  key(4);
};
export const swipe = (x1, y1, x2, y2, ms = 300) => shell(`input swipe ${x1} ${y1} ${x2} ${y2} ${ms}`);

export const screenSize = () => {
  const m = /(\d+)x(\d+)/.exec(shell('wm size').trim().split('\n').pop());
  return { w: +m[1], h: +m[2] };
};

export const shot = (name) => {
  mkdirSync(SHOTS, { recursive: true });
  const file = join(SHOTS, `${name}.png`);
  writeFileSync(file, execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64 << 20 }));
  return file;
};

/**
 * The web's measuring lesson (CLAUDE.md, LED-02): an accessible name is the
 * full string whatever the pixels do. So measure: no node may run past the
 * screen's right edge, which is how "two actions painted outside the
 * viewport" looked.
 */
export const overflow = (nodes, width) => nodes.filter((n) => n.x2 > width + 1 && (n.text || n.desc || n.id));

// ── the app ──────────────────────────────────────────────────────────────────
export const appPid = () => {
  try {
    return shell(`pidof ${PKG}`).trim();
  } catch {
    return '';
  }
};
export const launch = () => shell(`monkey -p ${PKG} -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1`);
export const stop = () => shell(`am force-stop ${PKG}`);
/** A clean install's state: no session, no data. Keychain entries go with it. */
export const reset = () => {
  stop();
  // A monkey swipe from the top edge can leave the notification shade open over
  // the next run; every tap then lands on Android, not the app.
  shell('cmd statusbar collapse');
  shell(`pm clear ${PKG}`);
  // pm clear revokes the dev reverse; Metro must still be reachable.
  adb('reverse', 'tcp:8081', 'tcp:8081');
  // Debug builds only: on Android 17 React Native's dev support asks for local
  // network access to reach Metro, and that prompt sits over the first screen.
  // The release manifest does not declare it, so the shipped app never asks.
  try {
    shell(`pm grant ${PKG} android.permission.ACCESS_LOCAL_NETWORK`);
  } catch {
    // Older Android: the permission does not exist and nothing is asked.
  }
};

/** Logcat lines that mean the JS crashed or React Native showed its red screen. */
export const jsErrors = () => {
  const out = adb('logcat', '-d', '-s', 'ReactNativeJS:E', 'AndroidRuntime:E', '*:F');
  const lines = out.split('\n').filter((l) => /ReactNativeJS|FATAL|AndroidRuntime/.test(l) && !/^---/.test(l));
  // uiautomator is a process of its own and sometimes dies mid-dump ("Bad
  // file descriptor"); that is the harness's crash, not the app's.
  const pidOf = (l) => l.split(/\s+/)[2];
  const harness = new Set(lines.filter((l) => /UiAutomation|uiautomator/.test(l)).map(pidOf));
  // A FATAL in another app (the Google app died on the emulator mid-run) is
  // that app's; only this app's process, or its JS, counts.
  const others = new Set(lines.filter((l) => /Process: /.test(l) && !/Process: in\.yourkhata\.app/.test(l)).map(pidOf));
  return lines.filter((l) => !harness.has(pidOf(l)) && !others.has(pidOf(l)));
};

/** The phone's clock, in ms — the same clock logcat stamps lines with. */
export const deviceNow = () => Math.round(Number(shell('date +%s.%N').trim()) * 1000);

/**
 * When the app logged `[ready] <screen>` (src/utils/perf.ts), in device ms,
 * or null. Waits up to `timeout` for the line to appear.
 */
export const readyAt = async (screen, timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const line = adb('logcat', '-d', '-v', 'epoch', '-s', 'ReactNativeJS:I')
      .split('\n')
      .find((l) => l.includes(`[ready] ${screen}`));
    if (line) return Math.round(Number(line.trim().split(/\s+/)[0]) * 1000);
    await sleep(250);
  }
  return null;
};
export const clearLogcat = () => adb('logcat', '-c');

// ── the API ──────────────────────────────────────────────────────────────────
let logOffset = 0;
/** Mark the log: `logSince()` reads only what came after. Bytes, not characters (H84). */
export const markLog = () => {
  logOffset = existsSync(API_LOG) ? fstatSync(openSync(API_LOG, 'r')).size : 0;
};
export const logSince = () => {
  if (!existsSync(API_LOG)) return '';
  const fd = openSync(API_LOG, 'r');
  const size = fstatSync(fd).size;
  const buf = Buffer.alloc(Math.max(0, size - logOffset));
  readSync(fd, buf, 0, buf.length, logOffset);
  closeSync(fd);
  return buf.toString('utf8');
};
/** Requests the API served since the mark, as `METHOD path?query status`. */
export const requestsSince = () =>
  [...logSince().matchAll(/"(GET|POST|PATCH|PUT|DELETE) (\S+) HTTP\/[\d.]+" (\d{3})/g)].map((m) => ({
    method: m[1],
    path: m[2],
    status: +m[3],
  }));

/** The six-digit code the console provider printed for this number since the mark. */
export const otpFor = async (mobile, timeout = 10000) => {
  const tail = mobile.slice(-3);
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const codes = [...logSince().matchAll(/to=\+91…(\d{3}) body=(\d{6}) is your/g)].filter((m) => m[1] === tail);
    if (codes.length) return codes[codes.length - 1][2];
    await sleep(300);
  }
  throw new Error(`no code for ${mobile}`);
};

/**
 * Access tokens live fifteen minutes and a two-size run is longer, so the
 * token a seed signed in with is kept as the caller's handle and swapped,
 * behind it, for a refreshed one the first time the server turns it away.
 */
const refreshFor = new Map(); // the caller's token → { refresh, access }
const send = (method, path, token, body, idem) =>
  fetch(`${API}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Client': 'api',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(idem ? { 'Idempotency-Key': idem } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
export const http = async (method, path, { token, body, key: idem } = {}) => {
  const held = token ? refreshFor.get(token) : undefined;
  let res = await send(method, path, held?.access ?? token, body, idem);
  if (res.status === 401 && held) {
    const r = await send('POST', '/auth/refresh', undefined, { refresh_token: held.refresh });
    const data = (await r.json().catch(() => ({}))).data;
    if (r.status === 200 && data?.access_token) {
      held.access = data.access_token;
      if (data.refresh_token) held.refresh = data.refresh_token;
      res = await send(method, path, held.access, body, idem);
    }
  }
  const json = await res.json().catch(() => ({}));
  // Sign-in and switch-tenant both hand out a pair; every pair is kept, so any token a seed holds can be refreshed.
  const pair = json?.data;
  if (pair?.access_token && pair?.refresh_token) refreshFor.set(pair.access_token, { access: pair.access_token, refresh: pair.refresh_token });
  return { status: res.status, json };
};

/** Sign in over the API exactly as the app does, for seeding and read-back. */
export const apiSignIn = async (mobile) => {
  markLog();
  const req = await http('POST', '/auth/otp/request', { body: { mobile, locale: 'en' } });
  if (req.status !== 200) throw new Error(`otp/request ${req.status} ${JSON.stringify(req.json)}`);
  const code = await otpFor(mobile);
  const ver = await http('POST', '/auth/otp/verify', {
    body: { challenge_id: req.json.data.challenge_id, code, device_label: 'e2e seed' },
  });
  if (ver.status !== 200) throw new Error(`otp/verify ${ver.status}`);
  return ver.json.data.access_token;
};

/** A fresh made-up Indian number per run, so runs never share a book. */
export const freshMobile = () => `+919${String(Date.now()).slice(-9)}`;

/** ₹4,500 / ₹1,23,456.50 — the app's rupees(), for comparing screen to API. */
export const rupees = (value) => {
  const n = Math.abs(Number(value));
  const [r, p] = n.toFixed(2).split('.');
  const g = r.length <= 3 ? r : `${r.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${r.slice(-3)}`;
  return p === '00' ? `₹${g}` : `₹${g}.${p}`;
};

/**
 * Wait for an id, scrolling down when it is not on screen yet. More grew
 * with dev's menu (Quotations, orders, challans…) and pushed Language below
 * the fold on a 720 px phone; a check that taps it must scroll like a person.
 */
export const scrollToId = async (id, timeout = 60000) => {
  const { w, h } = screenSize();
  const until = Date.now() + timeout;
  // On screen means wholly between the header and the tab bar, not merely in the tree:
  // a row under the bar is "found" and the tap lands on a tab (Cash book run tapped
  // Items), and a row flung past the top was "found" too and never pressed (5 Dec).
  // The floor is the tab bar's top when one is drawn, else the bottom edge: a sheet has
  // no tab bar, and a fixed 86 % floor never "saw" GST 18% in plain view (5 Dec).
  // One screen reading per step (each takes ~2.6 s): the row and the tab bar from the same tree.
  const visible = (n, tree) => {
    if (!n) return null;
    const bar = ['tab-home', 'tab-more'].map((t) => byId(t, tree)).find(Boolean);
    const floor = bar ? bar.y1 : h * 0.97;
    // A row clipped by the tab bar is reported upside down (top 1270, bottom 1108 on a
    // 1280 px screen) and passed both edges; it must also be the right way up and tall.
    return n.y2 - n.y1 > 24 && n.y1 >= h * 0.12 && n.y2 <= floor ? n : null;
  };
  let hit = null;
  let last = null;
  let stable = 0;
  while (Date.now() < until) {
    await sleep(300);
    const tree = dump();
    const node = byId(id, tree);
    const seen = visible(node, tree);
    // Tap only a row that has stopped: the same place in two readings in a row. A
    // settling list moved Cash book under the tab bar after it was "found", and the
    // tap landed on Items (5 Dec).
    // Still across THREE readings: More inserts rows as the business's features load, and
    // a row "still" for two readings moved before the tap (opened Purchases, 5 Dec).
    if (seen && last && seen.y1 === last.y1 && seen.y2 === last.y2) {
      stable += 1;
      if (stable >= 2) {
        hit = seen;
        break;
      }
    } else stable = 0;
    last = seen;
    if (seen) continue;
    // Past the top: come back a short way. Below, or not drawn yet: go on down.
    if (node && node.y1 < h * 0.12) shell(`input swipe ${Math.round(w / 2)} ${Math.round(h * 0.4)} ${Math.round(w / 2)} ${Math.round(h * 0.7)} 400`);
    else shell(`input swipe ${Math.round(w / 2)} ${Math.round(h * 0.78)} ${Math.round(w / 2)} ${Math.round(h * 0.3)} 400`);
  }
  return { hit };
};

/**
 * Hide the keyboard only when it is up. Escape (111) with no keyboard is
 * Back, and it walked the Cash book run off the screen it was checking.
 */
/**
 * Type into a field only once it has the keyboard. A tap that landed while a
 * sheet was still settling focused nothing, and the letters went to the debug
 * build as key commands: "r" reloads it, and the run woke on Home (6 Dec).
 */
export const typeInto = async (id, text) => {
  for (let i = 0; i < 5; i += 1) {
    const hit = (await scrollToId(id, 10000)).hit;
    if (!hit) break;
    tap(hit);
    await sleep(700);
    if (/mInputShown=true/.test(shell('dumpsys input_method'))) {
      await sleep(400); // the first letters typed while the keyboard settles can be dropped
      type(text);
      return true;
    }
  }
  throw new Error(`no keyboard came up for ${id}`);
};

export const hideKeyboard = () => {
  if (/mInputShown=true/.test(shell('dumpsys input_method'))) shell('input keyevent 111');
};

/**
 * A run that dies on a missing element leaves the emulator wherever the
 * NEXT run moves it, so the screen that explains the failure was lost.
 * Photograph it at the moment of death, then die as before.
 */
const onCrash = (error) => {
  try {
    const name = `crash-${process.argv[1]?.split('/').pop()?.replace('.mjs', '') ?? 'run'}`;
    shot(name);
    console.error(`(screen at the failure: ${name}.png)`);
  } catch {
    /* no emulator: the error below is the report */
  }
  console.error(error);
  process.exit(1);
};
process.on('uncaughtException', onCrash);
process.on('unhandledRejection', onCrash);

/**
 * Open a bottom tab and wait until its screen is up, tapping again if the first
 * tap was swallowed: a debug build that just lost Metro's live link redraws with
 * a banner, and the tap that lands mid-redraw opens nothing (shop menu, 5 Dec).
 */
export const openTab = async (tab, screenId) => {
  for (let i = 0; i < 4; i += 1) {
    const t = (await waitId(`tab-${tab}`, 10000)).hit;
    if (t) tap(t);
    const r = await waitId(screenId, 5000);
    if (r.hit) return r;
  }
  return { hit: null };
};
