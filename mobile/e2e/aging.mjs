#!/usr/bin/env node
/**
 * Business · Aging on a real emulator against the real API. Mehta Builders
 * has owed ₹1,200 since 100 days ago and Sunita Gupta ₹400 since this week;
 * Aging opened from More must show the SERVER's position on the tabs, its
 * bucket totals, Mehta first (oldest money first), each row's oldest bucket,
 * a refused future as-of date, and the other side when asked. Both sizes,
 * small in Hindi.
 *
 *   node e2e/aging.mjs [--shots]
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog, otpFor, overflow,
  requestsSince, reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [
  { size: '1080x2400', hi: false },
  { size: '720x1280', density: 320, hi: true },
];
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const daysAgo = (n) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
const inr = (v) => `${Number(v) < 0 ? '-' : ''}₹${Math.abs(Number(v)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const party = (name, amount, asOf) =>
  http('POST', '/parties', { token, key: `p-${name}-${mobile}`, body: { name, is_customer: true, is_supplier: false, opening_balance_amount: amount, opening_balance_direction: 'debit', opening_balance_as_of: asOf } });
await party('Mehta Builders', '1200.00', daysAgo(100));
await party('Sunita Gupta', '400.00', daysAgo(3));
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const aging = async (type = 'receivable') => (await http('GET', `/ledger/aging?type=${type}&as_of=${today}`, { token })).json;
const summary = (await http('GET', '/ledger/summary', { token })).json.data;
let server = await aging();
check('seed: two parties, one 90+ and one 0–30', server?.data?.length === 2 && Number(server.meta.totals['90_plus']) === 1200 && Number(server.meta.totals['0_30']) === 400, JSON.stringify(server).slice(0, 300));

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

for (const { size, density, hi } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: width, h: height } = screenSize();
  const at = `@ ${size}${hi ? ' hi' : ''}`;

  await signIn();
  tap((await waitId('tab-more', 10000)).hit);
  if (hi) {
    tap((await waitId('more-language', 8000)).hit);
    tap((await waitId('lang-hi', 5000)).hit);
    await sleep(1500);
    tap((await waitId('tab-more', 10000)).hit);
  }
  markLog();
  tap((await waitId('more-aging', 10000)).hit);
  let r = await waitFor((n) => texts(n).includes('Mehta Builders'), { timeout: 15000 });
  const all = texts(r.nodes ?? dump());
  check(`Aging lists the parties ${at}`, !!r.hit, all.join(' | ').slice(0, 300));
  check(`…the position on the tabs is the server's ${at}`, all.some((x) => x.includes(inr(summary.receivable))) && all.some((x) => x.includes(inr(summary.payable))), all.join(' | ').slice(0, 300));
  check(`…the 90+ total is the server's ${at}`, all.includes(inr(server.meta.totals['90_plus'])), all.join(' | ').slice(0, 300));
  check(`…Mehta (oldest money) comes first ${at}`, all.indexOf('Mehta Builders') < all.indexOf('Sunita Gupta'));
  check(`…each row says its oldest money ${at}`, all.some((x) => x.startsWith(inr('1200')) && x.includes('90+')), all.filter((x) => x.includes('·')).join(' | '));
  check(`…asked oldest first, as of today ${at}`, requestsSince().some((q) => q.path.includes('/ledger/aging?') && q.path.includes('ordering=-90_plus') && q.path.includes(`as_of=${today}`)));
  fits(`Aging ${at}`, width);
  if (SHOTS) shot(`aging-${size}`);

  // A future as-of is refused without asking the server.
  markLog();
  tap((await waitId('aging-as-of', 8000)).hit);
  shell('input keyevent KEYCODE_MOVE_END');
  for (let i = 0; i < 10; i += 1) shell('input keyevent 67');
  type('2999-01-01');
  shell('input keyevent 111');
  r = await waitId('aging-future', 5000);
  check(`a future as-of date is refused ${at}`, !!r.hit);
  check(`…without a request ${at}`, !requestsSince().some((q) => q.path.includes('as_of=2999')));
  if (SHOTS) shot(`aging-future-${size}`);
  tap((await waitId('aging-as-of', 8000)).hit);
  shell('input keyevent KEYCODE_MOVE_END');
  for (let i = 0; i < 10; i += 1) shell('input keyevent 67');
  type(today);
  shell('input keyevent 111');
  await waitFor((n) => texts(n).includes('Mehta Builders'), { timeout: 10000 });

  markLog();
  tap((await waitId('aging-side-payable', 5000)).hit);
  r = await waitId('aging-empty', 10000);
  check(`You will give asks for payables and is All settled ${at}`, !!r.hit && requestsSince().some((q) => q.path.includes('type=payable')));
  fits(`Aging payable ${at}`, width);
  if (SHOTS) shot(`aging-empty-${size}`);

  tap((await waitId('aging-side-receivable', 5000)).hit);
  r = await waitFor((n) => texts(n).includes('Mehta Builders'), { timeout: 10000 });
  tap(r.nodes.find((n) => n.text === 'Mehta Builders'));
  r = await waitId('screen-party', 10000);
  check(`a row opens that party ${at}`, !!r.hit);

  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
  if (hi) {
    tap((await waitId('party-back', 8000)).hit);
    tap((await waitId('aging-back', 8000)).hit);
    tap((await waitId('more-language', 8000)).hit);
    tap((await waitId('lang-en', 5000)).hit);
    await sleep(800);
  }
}
shell('wm size reset');
shell('wm density reset');
finish('mobile aging');
