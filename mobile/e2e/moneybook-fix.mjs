#!/usr/bin/env node
/**
 * Money Book · fixing a wrong entry, on a real emulator against the real local
 * API — the website's ⋯ on an entry (Change, Remove with a reason) and its Show
 * removed switch. Every effect is read back from the server: the removed entry
 * is kept and marked, the balance is what the server says, and the page shows
 * the server's figure without a pull to refresh. Both sizes, measured.
 *
 *   node e2e/moneybook-fix.mjs [--shots]
 */
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor,
  overflow, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [{ size: '1080x2400' }, { size: '720x1280', density: 320 }];

const fits = (label, W) => {
  const over = overflow(dump(), W);
  check(`${label}: nothing runs past the ${W}px screen`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
};

for (const { size, density } of SIZES) {
  shell(`wm size ${size}`);
  if (density) shell(`wm density ${density}`);
  else shell('wm density reset');
  const { w: W } = screenSize();
  const at = `@ ${size}`;

  // A fresh book: Ramesh, ₹1,200 of cement and the same ₹300 typed twice.
  const mobile = freshMobile();
  const token = await apiSignIn(mobile);
  const ramesh = (await http('POST', '/moneybook/people', { token, key: `p-${mobile}`, body: { name: 'Ramesh Kumar', mobile: '' } })).json.data;
  const entry = (body, k) => http('POST', `/moneybook/people/${ramesh.id}/entries`, { token, key: `${k}-${mobile}`, body });
  await entry({ kind: 'gave', amount: '1200.00', note: 'Cement bags' }, 'e1');
  await entry({ kind: 'gave', amount: '300.00', note: 'Sand twice' }, 'e2');
  const person = async () => (await http('GET', `/moneybook/people/${ramesh.id}`, { token })).json.data;
  const all = async () => (await http('GET', `/moneybook/people/${ramesh.id}/entries?include_removed=true&page_size=50`, { token })).json.data;
  check(`seed: Ramesh owes ₹1,500 ${at}`, Number((await person()).balance) === 1500);

  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(61000); // the server's sixty seconds since apiSignIn's code
  tap(byId('login-send', dump()));
  await waitText('Enter the code', 15000);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump()));
  type(code);
  await waitText('Ramesh Kumar', 30000);
  await sleep(1500);
  tap(byText('Ramesh Kumar', dump()));
  let r = await waitFor((n) => !!byId('screen-person', n) && !!byText('Sand twice', n), { timeout: 15000 });
  check(`Ramesh's page shows both entries ${at}`, !!r.hit && !!byText('Cement bags', r.nodes));

  // Remove the duplicate, with a reason.
  tap(byText('Sand twice', r.nodes));
  r = await waitFor((n) => !!byId('entry-remove', n), { timeout: 8000 });
  check(`tapping an entry offers Change and Remove ${at}`, !!r.hit && !!byId('entry-change', r.nodes));
  if (SHOTS) shot(`mbfix-actions-${size}`);
  fits(`entry actions ${at}`, W);
  tap(byId('entry-remove', r.nodes));
  r = await waitFor((n) => !!byId('entry-reason', n), { timeout: 8000 });
  tap(byId('entry-reason', r.nodes));
  type('typed twice');
  await sleep(500);
  if (SHOTS) shot(`mbfix-remove-${size}`);
  fits(`remove sheet ${at}`, W);
  tap(byId('entry-remove-confirm', dump()));
  r = await waitFor((n) => !byText('Sand twice', n) && !!byId('screen-person', n), { timeout: 15000 });
  const rows = await all();
  const gone = rows.find((e) => e.note === 'Sand twice' && e.kind === 'gave');
  check(`the server kept the entry, marked removed, with the reason ${at}`, gone?.status === 'removed' && rows.some((e) => e.reason.toLowerCase() === 'typed twice'), JSON.stringify(rows.map((e) => [e.kind, e.amount, e.status, e.reason])));
  let p = await person();
  check(`…and Ramesh now owes ₹1,200 ${at}`, Number(p.balance) === 1200, p.balance);
  r = await waitFor((n) => texts(n).includes(rupees(p.balance)), { timeout: 10000 });
  check(`the page shows the server's ₹1,200 without a refresh ${at}`, !!r.hit, texts(dump()).join(' | ').slice(0, 200));

  // Show removed: the removed row comes back, struck, with its reason, and offers nothing.
  tap(byId('person-show-removed', dump()));
  r = await waitFor((n) => !!byText('Sand twice', n), { timeout: 10000 });
  check(`Show removed brings it back, saying why ${at}`, !!r.hit && texts(r.nodes).some((x) => x.toLowerCase().includes('typed twice')), texts(r.nodes ?? []).join(' | ').slice(0, 200));
  if (SHOTS) shot(`mbfix-removed-${size}`);
  fits(`show removed ${at}`, W);
  tap(byText('Sand twice', r.nodes));
  await sleep(1200);
  check(`…and a removed row offers no actions ${at}`, !byId('entry-remove', dump()));
  tap(byId('person-show-removed', dump()));
  await waitFor((n) => !byText('Sand twice', n), { timeout: 10000 });

  // Change ₹1,200 to ₹1,250.
  tap(byText('Cement bags', dump()));
  r = await waitFor((n) => !!byId('entry-change', n), { timeout: 8000 });
  tap(byId('entry-change', r.nodes));
  r = await waitFor((n) => !!byId('screen-entry', n), { timeout: 10000 });
  check(`Change opens at the entry's own ₹1200 ${at}`, byId('entry-amount', r.nodes)?.text === '₹1200', byId('entry-amount', r.nodes)?.text);
  for (const k of ['del', 'del', '5', '0']) tap(byId(`key-${k}`, dump()));
  await sleep(500);
  check(`…and the after-line counts the old one off first ${at}`, texts(dump()).some((x) => x.includes(rupees('1250.00'))), texts(dump()).join(' | ').slice(0, 200));
  if (SHOTS) shot(`mbfix-change-${size}`);
  fits(`change entry ${at}`, W);
  tap(byId('entry-save', dump()));
  await waitId('screen-person', 15000);
  p = await person();
  check(`the server's balance is now ₹1,250 ${at}`, Number(p.balance) === 1250, p.balance);
  r = await waitFor((n) => texts(n).includes(rupees(p.balance)), { timeout: 10000 });
  check(`…and the page shows it without a refresh ${at}`, !!r.hit, texts(dump()).join(' | ').slice(0, 200));
  if (SHOTS) shot(`mbfix-changed-${size}`);
  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
}

shell('wm size reset');
shell('wm density reset');
finish('mobile money book fixes');
