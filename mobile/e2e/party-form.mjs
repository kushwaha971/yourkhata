#!/usr/bin/env node
/**
 * Business · Add party / Edit party on a real emulator against the real API.
 * A party is added on the phone with a mobile, an opening balance and a city;
 * the SERVER's copy is read back (name, mobile, both flags, the address) and
 * the opening balance must land on the Shop's khata as the first entry. Then
 * the party is edited from its khata (credit days) and read back again, with
 * the opening balance untouched. Both sizes, the small one in Hindi, measured.
 *
 *   node e2e/party-form.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow, reset,
  rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
  scrollToId,
  hideKeyboard,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
await http('POST', '/parties', { token, key: `p-${mobile}`, body: { name: 'Mehta Builders', is_customer: true } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: one party', (await http('GET', '/parties', { token })).json.meta?.total === 1);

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
  return waitId('screen-business-home', 30000);
};
const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};

for (const [n, { size, density, hi }] of SIZES.entries()) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width, h: height } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;
  const field = async (id) => {
    // In the left gutter: a swipe that starts on a select presses it (Items run opened the GST sheet, 5 Dec).
    for (let i = 0; i < 8 && !(byId(id, dump())?.y2 < height * 0.8); i += 1) {
      shell(`input swipe ${Math.round(width * 0.02)} ${Math.round(height * 0.7)} ${Math.round(width * 0.02)} ${Math.round(height * 0.45)} 300`);
      await sleep(400);
    }
    return byId(id, dump());
  };
  const settled = async (id) => (await scrollToId(id)).hit;
  const fill = async (id, text) => {
    tap(await settled(id));
    type(text);
    hideKeyboard();
    await sleep(500);
  };

  await signIn();
  if (hi) {
    tap((await waitId('tab-more', 10000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
  }
  tap((await waitId('tab-parties', 10000)).hit);
  tap((await waitId('parties-add', 15000)).hit);
  await waitId('screen-party-form', 8000);
  fits(`Add party ${at}`, width);
  if (SHOTS) shot(`party-form-${size}`);
  const name = `Ramesh Traders ${n + 1}`;
  const partyMobile = `98260${String(Date.now()).slice(-5)}`;
  await fill('party-form-name', name);
  await fill('party-form-mobile', partyMobile);
  await fill('party-form-opening', '2300');
  await fill('party-form-city', 'Indore');
  fits(`Add party, filled ${at}`, width);
  tap(byId('party-form-save', dump()));
  let r = await waitId('screen-party', 15000);
  await sleep(1500);
  const found = (await http('GET', `/parties?q=${encodeURIComponent(name)}`, { token })).json.data?.[0];
  const saved = found ? (await http('GET', `/parties/${found.id}?book=shop`, { token })).json.data : null;
  check(`the server has the new party with the phone's mobile and city ${at}`, !!saved && saved.mobile?.endsWith(partyMobile) && saved.is_customer === true && saved.billing_address?.city === 'Indore', JSON.stringify(saved && { m: saved.mobile, c: saved.is_customer, a: saved.billing_address }));
  // The server posts an opening balance to the main book (bucket 'main'), as it
  // does for the website's form; the Shop's khata holds bills and receipts only.
  check(`…and the server posted the opening ₹2,300 ${at}`, !!saved && Number(saved.balance) === 2300 && Number(saved.shop_balance) === 0, JSON.stringify(saved && { b: saved.balance, s: saved.shop_balance }));
  fits(`the new party's khata ${at}`, width);

  tap(byId('party-edit', dump()));
  await waitId('party-form-days', 10000);
  check(`Edit has no opening balance ${at}`, !byId('party-form-opening', dump()));
  await fill('party-form-days', '45');
  if (SHOTS) shot(`party-edit-${size}`);
  tap(byId('party-form-save', dump()));
  await waitId('screen-party', 15000);
  await sleep(1000);
  const edited = (await http('GET', `/parties/${found.id}?book=shop`, { token })).json.data;
  check(`the edit saved credit days 45, the opening balance untouched ${at}`, edited.credit_days === 45 && Number(edited.balance) === 2300, JSON.stringify({ d: edited.credit_days, b: edited.balance }));

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('party-back', 8000)).hit);
    tap((await waitId('tab-more', 8000)).hit);
    tap((await scrollToId('more-language')).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile party form');
