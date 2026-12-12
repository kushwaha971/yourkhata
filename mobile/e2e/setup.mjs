#!/usr/bin/env node
/**
 * Setting up a business on the phone, on a real emulator against the real
 * local API: Your businesses → Start another business → what you sell → your
 * shop → GST → ready → the new shop's Home. What the screen says is checked
 * against what the SERVER then holds (name, kind, state, city, GSTIN, step 4),
 * so a step that looks saved and is not fails here. Refusals are checked too
 * (no name, no state, a bad GSTIN), and Back from GST to fix the name must
 * edit the business, not make a second one. Measured at both sizes; the
 * second size runs in Hindi.
 *
 *   node e2e/setup.mjs [--shots]
 */
import {
  apiSignIn, back, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch,
  otpFor, overflow, reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
  scrollToId,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const W = {
  en: { kind: 'What do you sell?', shop: 'Your shop', gst: 'Do you have GST?', name: "Enter your shop's name.", state: 'Choose your state.', gstin: 'This GSTIN is not right', ready: 'is ready', hint: 'We fill your state from it: Uttar Pradesh.', home: 'Sales today' },
  hi: { kind: 'आप क्या बेचते हैं?', shop: 'आपकी दुकान', gst: 'क्या आपके पास GST है?', name: 'दुकान का नाम लिखें।', state: 'अपना राज्य चुनें।', gstin: 'यह GSTIN सही नहीं है', ready: 'तैयार है', hint: 'इससे आपका राज्य भर देंगे: उत्तर प्रदेश।', home: 'आज की बिक्री' },
};

const mobile = freshMobile();
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const withCheck = (f) => {
  let sum = 0;
  for (let i = 0; i < 14; i += 1) {
    const p = B36.indexOf(f[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return f + B36[(36 - (sum % 36)) % 36];
};
// One business per GSTIN on the server, so each run and each size gets its own.
const gstinFor = (n) => withCheck(`09ABCDE${mobile.slice(-4)}${'ABCDEFGH'[n]}1Z`);
let token = await apiSignIn(mobile);
check('seed: a new owner with no business', !!token);

let lastCodeAt = 0;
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
  tap(byId('login-code', dump()));
  type(code);
  return waitFor((n) => byId('screen-moneybook', n) || byId('screen-business-home', n), { timeout: 30000 });
};
const fits = (label, width) => {
  const over = overflow(dump(), width);
  check(`${label}: nothing runs past the ${width}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};
// The state sheet scrolls: swipe up inside it until the state is fully on screen, then tap it.
const pickState = async (code) => {
  for (let i = 0; i < 8; i += 1) {
    const nodes = dump();
    const row = byId(`setup-state-${code}`, nodes);
    const { h } = screenSize();
    if (row && row.y1 > 0 && row.y2 < h * 0.92) {
      tap(row);
      return { hit: row, nodes };
    }
    const { w } = screenSize();
    shell(`input swipe ${Math.round(w / 2)} ${Math.round(h * 0.85)} ${Math.round(w / 2)} ${Math.round(h * 0.6)} 400`);
    await sleep(500);
  }
  return { hit: null, nodes: dump() };
};

const field = async (id, text) => {
  tap((await waitId(id, 8000)).hit);
  shell('input keyevent KEYCODE_MOVE_END');
  for (let i = 0; i < 40; i += 1) shell('input keyevent KEYCODE_DEL');
  if (text) type(text);
  shell('input keyevent KEYCODE_BACK'); // close the keyboard so the next control is on screen
  await sleep(300);
};
const toHub = async () => {
  tap((await waitId('tab-more', 10000)).hit);
  tap((await scrollToId('more-apps')).hit);
  await waitId('apps-businesses', 10000);
  tap(byId('apps-businesses', dump()));
  return waitId('screen-hub', 8000);
};

let n = 0;
for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;
  const w = hi ? W.hi : W.en;
  n += 1;
  const shopName = `Verma Store ${n}`;

  await signIn();
  if (hi) {
    tap((await waitId('tab-more', 10000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
  }
  await toHub();
  tap((await waitId('hub-start', 8000)).hit);
  let r = await waitId('screen-setup-kind', 8000);
  check(`Start another business opens step 1 on the phone ${at}`, !!r.hit && !!byText(w.kind, r.nodes), texts(r.nodes).join(' | '));
  fits(`step 1 ${at}`, width);
  if (SHOTS) shot(`setup-1-${size}`);

  tap(byId('setup-kind-kirana', dump()));
  r = await waitId('screen-setup-shop', 8000);
  check(`a kind opens Your shop ${at}`, !!byText(w.shop, r.nodes));
  // The phone number is the owner's, filled in.
  check(`the shop phone starts as the owner's mobile ${at}`, texts(r.nodes).includes(mobile.slice(3)), texts(r.nodes).join(' | '));

  // Refused: no name, no state — and nothing sent.
  tap(byId('setup-next', dump()));
  r = await waitText(w.name, 5000);
  check(`no name and no state are refused by name ${at}`, !!r.hit && !!byText(w.state, r.nodes), texts(r.nodes).join(' | '));
  fits(`step 2 refused ${at}`, width);

  await field('setup-name', 'Verma%sTypo');
  await field('setup-city', 'Lucknow');
  tap(byId('setup-state', dump()));
  r = await pickState('09');
  await sleep(600);
  if (SHOTS) shot(`setup-2-${size}`);
  fits(`step 2 filled ${at}`, width);
  tap(byId('setup-next', dump()));
  r = await waitId('screen-setup-gst', 20000);
  check(`Next makes the business and opens GST ${at}`, !!r.hit && !!byText(w.gst, r.nodes), texts(r.nodes).join(' | '));

  // Back to fix the name: an edit, never a second business.
  back();
  await waitId('screen-setup-shop', 5000);
  await field('setup-name', shopName.replace(/ /g, '%s'));
  tap(byId('setup-next', dump()));
  await waitId('screen-setup-gst', 20000);

  tap(byId('setup-gst', dump()));
  await field('setup-gstin', '12345');
  tap(byId('setup-finish', dump()));
  r = await waitFor((nodes) => texts(nodes).some((x) => x.startsWith(w.gstin)), { timeout: 5000 });
  check(`a GSTIN of the wrong shape is refused ${at}`, !!r.hit, texts(r.nodes ?? dump()).join(' | '));
  const myGstin = gstinFor(n);
  await field('setup-gstin', myGstin);
  r = await waitText(w.hint, 5000);
  check(`the GSTIN fills the state, said under it ${at}`, !!r.hit, texts(r.nodes).join(' | '));
  fits(`step 3 ${at}`, width);
  if (SHOTS) shot(`setup-3-${size}`);
  tap(byId('setup-finish', dump()));
  r = await waitId('screen-setup-ready', 20000);
  check(`finishing says the shop is ready, by name ${at}`, !!r.hit && texts(r.nodes).some((x) => x.includes(shopName) && x.includes(w.ready)), texts(r.nodes ?? []).join(' | '));
  fits(`ready ${at}`, width);
  if (SHOTS) shot(`setup-4-${size}`);

  // What the server now holds.
  token = await apiSignIn(mobile);
  const me = (await http('GET', '/auth/me', { token })).json.data;
  const mine = me.tenants.filter((x) => x.name.startsWith('Verma'));
  check(`the server has exactly one new business, not two ${at}`, mine.length === n, mine.map((x) => x.name).join(', '));
  const made = mine.find((x) => x.name === shopName);
  check(`its name is the fixed one ${at}`, !!made, mine.map((x) => x.name).join(', '));
  if (made) {
    const sw = await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.id } });
    const t2 = sw.json.data?.access_token;
    const cur = (await http('GET', '/tenants/current', { token: t2 })).json.data;
    check(
      `the server holds the kind, town, GSTIN, its state and a finished setup ${at}`,
      cur.business_type === 'kirana' && cur.address?.city === 'Lucknow' && cur.gstin === myGstin && cur.state_code === '09' && cur.gst_type === 'regular' && cur.onboarding_step === 4,
      JSON.stringify({ k: cur.business_type, c: cur.address?.city, g: cur.gstin, s: cur.state_code, t: cur.gst_type, o: cur.onboarding_step })
    );
  }

  tap(byId('setup-open', dump()));
  r = await waitId('screen-business-home', 15000);
  check(`the button opens the new shop's Home ${at}`, !!r.hit && texts(r.nodes).includes(shopName) && texts(r.nodes).includes(w.home), texts(r.nodes ?? []).join(' | '));

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    // Leave the app in English for the next harness.
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile setup');
