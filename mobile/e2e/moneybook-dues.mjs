#!/usr/bin/env node
/**
 * Money Book · Old dues and Reminders against the website's figures, on a real
 * emulator and the real local API. The owner sets Old dues to 45 days on the
 * server (the website's setting); the phone must use 45 and 90, not a fixed 30,
 * and put each person in the band the server puts them in. A reminder logged
 * on the server shows on the Reminded row with its channel and words, as the
 * website's Reminders log does. Both sizes, measured.
 *
 *   node e2e/moneybook-dues.mjs [--shots]
 */
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor,
  overflow, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [{ size: '1080x2400' }, { size: '720x1280', density: 320 }];
const daysAgo = (n) => new Date(Date.now() + 5.5 * 3600e3 - n * 86400e3).toISOString().slice(0, 10);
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

  const mobile = freshMobile();
  const token = await apiSignIn(mobile);
  await http('PATCH', '/moneybook/settings', { token, body: { old_dues_days: 45 } });
  const add = async (name, phone, k) => (await http('POST', '/moneybook/people', { token, key: `${k}-${mobile}`, body: { name, mobile: phone } })).json.data;
  const entry = (id, body, k) => http('POST', `/moneybook/people/${id}/entries`, { token, key: `${k}-${mobile}`, body });
  const mohan = await add('Mohan Lal', '9826011111', 'a'); // quiet 100 days: over 90
  const geeta = await add('Geeta Devi', '9826022222', 'b'); // quiet 60 days: over 45, not 90
  const ravi = await add('Ravi Patel', '9826033333', 'c'); // quiet 40 days with the setting at 45: not old
  await entry(mohan.id, { kind: 'gave', amount: '2500.00', note: 'Old loan', entry_date: daysAgo(100) }, 'e1');
  await entry(geeta.id, { kind: 'gave', amount: '1800.00', note: 'Rice', entry_date: daysAgo(60) }, 'e2');
  await entry(ravi.id, { kind: 'gave', amount: '700.00', note: 'Oil', entry_date: daysAgo(40) }, 'e3');
  const words = 'Hi Geeta, please pay the ₹1,800.';
  await http('POST', '/moneybook/reminders', { token, key: `r-${mobile}`, body: { person_id: geeta.id, tone: 'polite', channel: 'whatsapp', text: words } });

  const settings = (await http('GET', '/moneybook/settings', { token })).json.data;
  check(`seed: the owner's Old dues setting is 45 days ${at}`, settings.old_dues_days === 45, JSON.stringify(settings));
  const server45 = (await http('GET', '/moneybook/old-dues?page_size=100', { token })).json;
  const server90 = (await http('GET', '/moneybook/old-dues?days=90&page_size=100', { token })).json;
  check(`the server answers 45 days with no days asked ${at}`, server45.meta.days === 45, JSON.stringify(server45.meta));

  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(61000);
  tap(byId('login-send', dump()));
  await waitText('Enter the code', 15000);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump()));
  type(code);
  await waitText('Mohan Lal', 30000);
  await sleep(1500);

  // Old dues: 90 and 45, from the server, each person in the server's band.
  tap(byId('tab-oldDues', dump()));
  let r = await waitFor((n) => !!byId('old-due-row', n), { timeout: 15000 });
  const t1 = texts(r.nodes ?? []);
  check(`Old dues uses the owner's 45 days, not 30 ${at}`, t1.some((x) => x.includes('Over 90 days')) && t1.some((x) => x.includes('Over 45 days')) && !t1.some((x) => x.includes('Over 30 days')), t1.join(' | ').slice(0, 300));
  const over90 = server90.data.map((p) => p.name);
  check(`Over 90 days lists who the server lists: ${over90.join(', ')} ${at}`, over90.length === 1 && over90[0] === 'Mohan Lal' && t1.includes('Mohan Lal') && !t1.includes('Geeta Devi'), t1.join(' | ').slice(0, 300));
  check(`…with the server's figure, ${rupees(server90.data[0]?.balance)} ${at}`, t1.some((x) => x.includes(rupees(server90.data[0]?.balance))));
  if (SHOTS) shot(`mbdues-90-${size}`);
  fits(`old dues over 90 ${at}`, W);
  // The chip is the second "Over 45 days" (the first is the tile); tap the last one.
  const chips = dump().filter((n) => n.text === 'Over 45 days');
  tap(chips[chips.length - 1]);
  r = await waitFor((n) => !!byText('Geeta Devi', n), { timeout: 8000 });
  const between = server45.data.filter((p) => !over90.includes(p.name)).map((p) => p.name);
  const t2 = texts(r.nodes ?? []);
  check(`Over 45 days lists ${between.join(', ')} and not Ravi (40 days) ${at}`, between.join() === 'Geeta Devi' && !!r.hit && !t2.includes('Ravi Patel') && !t2.includes('Mohan Lal'), t2.join(' | ').slice(0, 300));
  if (SHOTS) shot(`mbdues-45-${size}`);
  fits(`old dues over 45 ${at}`, W);

  // Reminders: Geeta was reminded; her row says WhatsApp and the words.
  tap(byId('tab-reminders', dump()));
  r = await waitFor((n) => !!byId('screen-reminders', n) && !!byText('Reminded', n), { timeout: 15000 });
  const t3 = texts(r.nodes ?? []);
  check(`Not reminded shows Mohan and Ravi, not Geeta ${at}`, t3.includes('Mohan Lal') && t3.includes('Ravi Patel') && !t3.includes('Geeta Devi'), t3.join(' | ').slice(0, 300));
  tap(byText('Reminded', r.nodes));
  r = await waitFor((n) => !!byText('Geeta Devi', n), { timeout: 8000 });
  const t4 = texts(r.nodes ?? []);
  check(`Geeta's Reminded row says WhatsApp and the words sent ${at}`, t4.some((x) => x.includes('WhatsApp') && x.includes(words)), t4.join(' | ').slice(0, 300));
  if (SHOTS) shot(`mbdues-reminded-${size}`);
  fits(`reminded ${at}`, W);
  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
}

shell('wm size reset');
shell('wm density reset');
finish('mobile money book old dues and reminders');
