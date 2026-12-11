#!/usr/bin/env node
/**
 * Import students from a register (dev's /imports?kind=students, IMP-01),
 * against the live API, on both sizes: a CSV of two good rows and one with a
 * bad mobile goes up, the server's check is shown (1 row has problems, Row 4),
 * Import saves the two good ones, and the server then has exactly those two
 * students. Importing the same file again adds nobody (duplicates skipped).
 * Android's file picker cannot be driven by adb, so the debug build's hook
 * hands the file over (YkMediaModule.e2eFile); the template's Download opens
 * the share sheet with a real file.
 *
 *   node e2e/import.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const PKG = 'in.yourkhata.app';
const chooserUp = () => /Chooser|ResolverActivity|intentresolver/.test(shell('dumpsys window | grep mCurrentFocus'));
const leaveFile = (csv) => {
  shell(`run-as ${PKG} sh -c 'mkdir -p files && echo ${Buffer.from(csv).toString('base64')} | base64 -d > files/e2e-import.csv'`);
  if (!shell(`run-as ${PKG} cat files/e2e-import.csv`).includes('Pooja Shinde')) throw new Error('could not leave the import file');
};
let lastCodeAt = 0;

for (const [size, density] of [['1080x2400', null], ['720x1280', 320]]) {
  shell(`wm size ${size}`);
  shell(density ? `wm density ${density}` : 'wm density reset');

  const m = freshMobile();
  let token = await apiSignIn(m);
  const made = await http('POST', '/tenants', { token, key: `t-${m}`, body: { name: 'Vidya Library', apps: ['library'], state_code: '23' } });
  token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
  for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
  const me = (await http('GET', '/auth/me', { token })).json.data;
  await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'library' } });
  await http('PUT', '/library/seats', { token, body: { count: 20 } });
  const shifts = (await http('GET', '/library/shifts', { token })).json.data ?? [];
  const morning = shifts.find((x) => x.name === 'Morning') ?? shifts[0];
  await http('PATCH', `/library/shifts/${morning?.id}`, { token, body: { name: morning?.name, monthly_fee: '800', is_full_day: false } });
  const tail = m.slice(-6);
  const csv = [
    'name,mobile,shift,seat,monthly_fee,joined,paid_till',
    `Pooja Shinde,98901${tail.slice(1)},Morning,8,800,04/06/2026,02/11/2026`,
    `Rahul Gaikwad,97640${tail.slice(1)},Morning,9,800,02/01/2026,25/10/2026`,
    'Bad Mobile,12345,Morning,10,800,02/01/2026,25/10/2026',
  ].join('\n') + '\n';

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

  tap((await waitId('tab-students', 30000)).hit);
  tap((await waitId('students-import', 10000)).hit);
  await waitId('import-choose', 10000);
  const { w } = screenSize();
  check(`${size}: Import students opens from Students`, texts(dump()).includes('Import students'));
  check(`${size}: start screen fits`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  shot(`import-start-${size}`);

  tap(byId('import-template-download', dump()));
  const up = await waitFor(chooserUp, { timeout: 10000 });
  check(`${size}: the template goes to the share sheet as a file`, !!up.hit && /students-template\.csv/.test(texts(dump()).join(' ')), texts(dump()).slice(0, 4).join(' | '));
  // Let the share sheet finish opening, or Back lands before it and leaves the screen.
  await sleep(1500);
  shell('input keyevent 4');
  await sleep(1000);
  check(`${size}: Back from the share sheet returns to the import`, !!(await waitId('import-choose', 8000)).hit);

  leaveFile(csv);
  tap((await waitId('import-choose', 8000)).hit);
  const review = await waitId('import-review', 30000);
  const t1 = texts(dump());
  check(`${size}: the server's check is shown: 1 row has problems, row 4`, !!review.hit && t1.includes('1 row has problems') && t1.some((x) => /^Row 4 · /.test(x)), t1.slice(0, 14).join(' | '));
  check(`${size}: review fits`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  shot(`import-review-${size}`);
  const commit = byId('import-commit', dump());
  check(`${size}: Import offers the 2 good rows, skipping 1`, !!commit && t1.some((x) => /Import 2 good rows, skip 1/.test(x)));
  tap(commit);
  const done = await waitId('import-done', 60000);
  check(`${size}: 2 students imported`, !!done.hit && texts(dump()).includes('2 students imported'), texts(dump()).slice(0, 10).join(' | '));
  shot(`import-done-${size}`);
  const rows = (await http('GET', '/library/students?page_size=50', { token })).json.data ?? [];
  const names = rows.map((s) => s.name).sort();
  check(`${size}: the server has exactly Pooja and Rahul`, names.join(',') === 'Pooja Shinde,Rahul Gaikwad', JSON.stringify(names));
  tap(byId('import-go', dump()));
  const list = await waitFor((n) => texts(n).includes('Pooja Shinde'), { timeout: 10000 });
  check(`${size}: Go to students shows them`, !!list.hit);

  // The same register again: nobody doubled.
  tap((await waitId('students-import', 10000)).hit);
  leaveFile(csv);
  tap((await waitId('import-choose', 8000)).hit);
  await waitId('import-review', 30000);
  const again = byId('import-commit', dump());
  if (again) {
    tap(again);
    await waitId('import-done', 60000);
  }
  const after = (await http('GET', '/library/students?page_size=50', { token })).json.data ?? [];
  check(`${size}: the same file again adds nobody`, after.length === 2, JSON.stringify(after.map((s) => s.name)));
}
shell('wm size reset');
shell('wm density reset');
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('import students');
