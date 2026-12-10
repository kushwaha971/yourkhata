#!/usr/bin/env node
/**
 * Money Book · a person's page, on a real emulator against the real local API:
 * the website's ⋯ → Edit person (read back from the server), Call (the dialer
 * opens on the person's number), and the person's own report (the server's
 * `?person=` figures, compared). Both sizes, measured.
 *
 *   node e2e/moneybook-person.mjs [--shots]
 */
import {
  apiSignIn, byId, byText, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor,
  overflow, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const SHOTS = process.argv.includes('--shots');
const SIZES = [{ size: '1080x2400' }, { size: '720x1280', density: 320 }];
const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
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
  const ramesh = (await http('POST', '/moneybook/people', { token, key: `p-${mobile}`, body: { name: 'Ramesh Kumar', mobile: '9826044556' } })).json.data;
  const sunil = (await http('POST', '/moneybook/people', { token, key: `q-${mobile}`, body: { name: 'Sunil Shah', mobile: '' } })).json.data;
  await http('POST', `/moneybook/people/${ramesh.id}/entries`, { token, key: `e1-${mobile}`, body: { kind: 'gave', amount: '1200.00', note: 'Cement bags' } });
  await http('POST', `/moneybook/people/${ramesh.id}/entries`, { token, key: `e2-${mobile}`, body: { kind: 'got', amount: '200.00', note: 'Part paid' } });
  await http('POST', `/moneybook/people/${sunil.id}/entries`, { token, key: `e3-${mobile}`, body: { kind: 'gave', amount: '900.00', note: 'Sunil only' } });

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
  await waitText('Ramesh Kumar', 30000);
  await sleep(1500);
  tap(byText('Ramesh Kumar', dump()));
  let r = await waitFor((n) => !!byId('person-report', n), { timeout: 15000 });
  check(`Ramesh's page offers Report, Call and More ${at}`, !!r.hit && !!byId('person-call', r.nodes) && !!byId('person-more', r.nodes));
  const head = texts(r.nodes).join(' | ');
  check(`the header says "To get from Ramesh" and "since" ${at}`, head.includes('To get from Ramesh') && /· since \d+ \w+/.test(head), head.slice(0, 200));
  fits(`person page ${at}`, W);

  // You got ₹300: "After this" is the server's own preview, nothing saved.
  tap(byId('person-got', dump()));
  await waitId('key-3', 8000);
  for (const k of ['3', '0', '0']) tap(byId(`key-${k}`, dump()));
  const pv = (await http('POST', `/moneybook/people/${ramesh.id}/entries?preview=true`, { token, key: `pv-${mobile}-${size}`, body: { kind: 'got', amount: '300.00', note: '', entry_date: '' } })).json.data;
  r = await waitFor((n) => texts(n).some((x) => x.startsWith('After this') && x.includes(rupees(pv.balance_after))), { timeout: 8000 });
  check(`"After this" shows the server's ${rupees(pv.balance_after)} ${at}`, !!r.hit, texts(dump()).join(' | ').slice(0, 200));
  check(`…and nothing was saved by asking ${at}`, (await http('GET', `/moneybook/people/${ramesh.id}`, { token })).json.data.balance === '1000.00');
  if (SHOTS) shot(`mbperson-after-${size}`);
  shell('input keyevent KEYCODE_BACK');
  await waitId('person-more', 8000);
  if (SHOTS) shot(`mbperson-page-${size}`);

  // Report: the server's own figures for Ramesh only.
  tap(byId('person-report', dump()));
  const rep = (await http('GET', `/moneybook/report?person=${ramesh.id}&from=${today.slice(0, 8)}01&to=${today}`, { token })).json;
  r = await waitFor((n) => !!byId('report-entry', n), { timeout: 15000 });
  const line = texts(dump()).join(' | ');
  check(`Ramesh's report shows the server's gave and got for him ${at}`, !!r.hit && line.includes(rupees(rep.meta.summary.you_gave)) && line.includes(rupees(rep.meta.summary.you_got)), `${rep.meta.summary.you_gave}/${rep.meta.summary.you_got} | ${line.slice(0, 200)}`);
  check(`…only his entries, not Sunil's ${at}`, !line.includes('Sunil only') && line.includes('Cement bags') && rep.data.every((e) => e.person_id === ramesh.id), line.slice(0, 200));
  fits(`person report ${at}`, W);
  if (SHOTS) shot(`mbperson-report-${size}`);
  tap(byId('report-back', dump()));
  await waitId('person-call', 10000);

  // Call: the phone's dialer opens on his number.
  tap(byId('person-call', dump()));
  await sleep(2500);
  const focus = shell('dumpsys window | grep -E "mCurrentFocus|mFocusedApp"');
  check(`Call opens the dialer ${at}`, /dialer|contacts/i.test(focus), focus.trim().slice(0, 200));
  shell('input keyevent KEYCODE_BACK');
  await sleep(800);
  shell('input keyevent KEYCODE_BACK');
  r = await waitFor((n) => !!byId('person-more', n), { timeout: 10000 });
  check(`…and back comes to his page ${at}`, !!r.hit);

  // Edit person: rename, read back from the server.
  tap(byId('person-more', dump()));
  tap((await waitId('person-edit', 8000)).hit);
  r = await waitFor((n) => !!byId('add-name', n), { timeout: 8000 });
  check(`Edit opens with his number filled ${at}`, texts(r.nodes).some((x) => x.includes('9826044556')), texts(r.nodes).join(' | ').slice(0, 200));
  tap(byId('add-name', r.nodes));
  shell('input keyevent KEYCODE_MOVE_END');
  // "Kumar" off, the space kept: adb's text input cannot type a space.
  for (let i = 0; i < 5; i += 1) shell('input keyevent KEYCODE_DEL');
  type('Verma');
  await sleep(400);
  fits(`edit person ${at}`, W);
  if (SHOTS) shot(`mbperson-edit-${size}`);
  shell('input keyevent KEYCODE_BACK');
  await sleep(400);
  tap((await waitId('add-save', 5000)).hit);
  r = await waitFor((n) => !!byId('screen-person', n) && !!byText('Ramesh Verma', n), { timeout: 15000 });
  const saved = (await http('GET', `/moneybook/people/${ramesh.id}`, { token })).json.data;
  check(`the server has the new name, same number, same balance ${at}`, saved.name === 'Ramesh Verma' && saved.mobile.endsWith('9826044556') && Number(saved.balance) === 1000, JSON.stringify(saved).slice(0, 200));
  check(`…and his page shows it without a refresh ${at}`, !!r.hit);
  shell('input keyevent KEYCODE_BACK');
  r = await waitFor((n) => !!byText('Ramesh Verma', n) && !byId('screen-person', n), { timeout: 10000 });
  check(`…and so does the People list ${at}`, !!r.hit, texts(dump()).join(' | ').slice(0, 200));

  // No mobile, no Call.
  tap(byText('Sunil Shah', dump()));
  r = await waitFor((n) => !!byId('person-more', n), { timeout: 10000 });
  check(`a person with no number has no Call ${at}`, !!r.hit && !byId('person-call', r.nodes));
  check(`…and a settled-free page still names him: "To get from Sunil" ${at}`, texts(r.nodes).includes('To get from Sunil'));
  const errors = jsErrors();
  check(`no crash or JS error ${at}`, errors.length === 0, errors.slice(0, 2).join(' | '));
}
shell('wm size reset');
shell('wm density reset');
finish('mobile money book person');
