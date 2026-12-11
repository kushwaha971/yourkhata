#!/usr/bin/env node
/**
 * The promised day in the Money Book (owner, 11 Dec), against the live API, on
 * both sizes: a person's page says "Add the day they will pay", Tomorrow is
 * chosen and the SERVER then holds it; Reminders opens with the person due
 * today in "Due today · 1" and the others under "Coming"; a past day is refused
 * by the server. Late is seeded straight into the test database (the server
 * rightly refuses a past day), so Reminders opens on "Late · 1".
 *
 *   node e2e/moneybook-promise.mjs
 */
import { execFileSync } from 'node:child_process';
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
// Only the local test database: a past promise cannot be made through the API.
const sql = (q) => execFileSync('psql', ['-h', process.env.PGHOST ?? '/tmp', '-U', process.env.PGUSER ?? process.env.USER, process.env.MOBILE_DB ?? 'yourkhata_mobile_e2e', '-Atc', q], { encoding: 'utf8' });
const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
let lastCodeAt = 0;

for (const [size, density] of [['1080x2400', null], ['720x1280', 320]]) {
  shell(`wm size ${size}`);
  shell(density ? `wm density ${density}` : 'wm density reset');
  const m = freshMobile();
  const token = await apiSignIn(m);
  const mk = async (name, mob, amount) => {
    const p = (await http('POST', '/moneybook/people', { token, key: `${name}-${m}`, body: { name, mobile: mob } })).json.data;
    await http('POST', `/moneybook/people/${p.id}/entries`, { token, key: `e-${name}-${m}`, body: { kind: 'gave', amount } });
    return p;
  };
  const ramesh = await mk('Ramesh Kumar', '9826044556', '1200');
  const sita = await mk('Sita Devi', '9826044557', '500');
  const gita = await mk('Gita Rani', '9826044558', '300');
  sql(`update moneybook_person set promise_on = '${yesterday}' where id = '${gita.id}'`);
  const set = await http('PATCH', `/moneybook/people/${sita.id}`, { token, body: { promise_on: today } });
  check(`${size} seed: Sita promised today`, set.json.data?.promise_on === today, JSON.stringify(set.json).slice(0, 160));
  const past = await http('PATCH', `/moneybook/people/${ramesh.id}`, { token, body: { promise_on: '2020-01-01' } });
  check(`${size}: the server refuses a past day`, past.status === 400, String(past.status));

  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(m.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  tap(byId('login-send', dump()));
  lastCodeAt = Date.now();
  await waitText('Enter the code', 15000);
  const code = await otpFor(m);
  tap(byId('login-code', dump()));
  type(code);
  await waitText('Ramesh Kumar', 30000);
  const { w } = screenSize();

  tap(byText('Ramesh Kumar', dump()));
  const row = await waitId('person-promise', 15000);
  check(`${size}: Ramesh's page offers "Add the day they will pay"`, texts(dump()).includes('Add the day they will pay'));
  check(`${size}: person page fits`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  tap(row.hit);
  tap((await waitId('promise-1', 8000)).hit);
  const said = await waitFor((n) => texts(n).some((x) => /^Promised to pay /.test(x)), { timeout: 10000 });
  check(`${size}: the page now says when he promised`, !!said.hit);
  shot(`promise-person-${size}`);
  const back = (await http('GET', `/moneybook/people/${ramesh.id}`, { token })).json.data;
  check(`${size}: the server holds tomorrow (${tomorrow})`, back?.promise_on === tomorrow, JSON.stringify(back?.promise_on));

  tap((await waitId('person-back', 5000)).hit);
  await sleep(1200);
  if (!byId('tab-reminders', dump())) { shell('input keyevent 4'); await sleep(1000); }
  tap((await waitId('tab-reminders', 10000)).hit);
  const lateChip = await waitFor((n) => texts(n).includes('Late · 1'), { timeout: 10000 });
  const t0 = texts(dump());
  check(`${size}: Reminders opens on "Late · 1" with Gita only`, !!lateChip.hit && t0.includes('Gita Rani') && !t0.includes('Sita Devi') && !t0.includes('Ramesh Kumar'), t0.slice(0, 14).join(' | '));
  check(`${size}: Gita's row says she is late`, t0.some((x) => /late/i.test(x) && /Promised|promised/.test(x)), t0.filter((x) => /romised/.test(x)).join(' | '));
  shot(`promise-late-${size}`);
  tap(byId('reminder-chips-today', dump()));
  const chips = await waitFor((n) => texts(n).includes('Sita Devi'), { timeout: 8000 });
  const t1 = texts(dump());
  check(`${size}: "Due today · 1" shows Sita only`, !!chips.hit && t1.includes('Due today · 1') && !t1.includes('Ramesh Kumar') && !t1.includes('Gita Rani'), t1.slice(0, 14).join(' | '));
  check(`${size}: Ramesh is under "Coming · 1"`, t1.includes('Coming · 1'));
  check(`${size}: reminders fit`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  shot(`promise-reminders-${size}`);
  tap(byId('reminder-chips-coming', dump()));
  const coming = await waitFor((n) => texts(n).includes('Ramesh Kumar'), { timeout: 8000 });
  check(`${size}: Coming shows Ramesh`, !!coming.hit);
}
shell('wm size reset');
shell('wm density reset');
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('money book promised day');
