#!/usr/bin/env node
/**
 * Pick from phone contacts (Money Book's Add person) and the book scan
 * (Library's Books), against the live API, on both sizes. Android's contact
 * picker and Play services' scanner cannot be driven by adb, so the debug
 * build's hook answers in their place (YkMediaModule.e2eFile): what is tested
 * is everything after the pick — the +91 dropped, the form filled, the
 * person or book saved and read back from the server.
 *
 *   node e2e/contacts-scan.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, otpFor, overflow,
  reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const PKG = 'in.yourkhata.app';
const leave = (file, text) => {
  shell(`run-as ${PKG} sh -c 'mkdir -p files && echo "${text}" > files/${file}'`);
  // The hook must be in place before the tap, or the real picker/scanner opens instead.
  if (!shell(`run-as ${PKG} cat files/${file}`).includes(text.split('|')[0])) throw new Error(`could not leave ${file}`);
};
let lastCodeAt = 0;
const signIn = async (mobile) => {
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
};
const fits = (label, w) => check(`${label}: nothing off the screen`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));

for (const [size, density] of [['1080x2400', null], ['720x1280', 320]]) {
  shell(`wm size ${size}`);
  shell(density ? `wm density ${density}` : 'wm density reset');

  // ── Money Book: Add person from a contact ──
  const m1 = freshMobile();
  const t1 = await apiSignIn(m1);
  await http('POST', '/moneybook/people', { token: t1, key: `p-${m1}`, body: { name: 'Ramesh Kumar', mobile: '' } });
  await signIn(m1);
  await waitText('Ramesh Kumar', 30000);
  const { w } = screenSize();
  tap((await waitId('moneybook-add', 10000)).hit);
  const btn = await waitId('add-from-contacts', 8000);
  check(`${size}: Add person offers Pick from phone contacts`, !!btn.hit);
  fits(`${size} add person`, w);
  shot(`contacts-add-${size}`);
  leave('e2e-contact.txt', 'Sita Devi|+91 98260 12345');
  // Name takes focus on open and the keyboard shifts the form: tap where the button is NOW.
  await sleep(1200);
  tap(byId('add-from-contacts', dump()));
  const filled = await waitFor((n) => texts(n).includes('Sita Devi') && texts(n).some((x) => x.replace(/\D/g, '') === '9826012345'), { timeout: 8000 });
  check(`${size}: the contact fills Name and Mobile, +91 dropped`, !!filled.hit, texts(dump()).slice(0, 12).join(' | '));
  tap(byId('add-save', dump()));
  await waitId('screen-person', 15000);
  const people = (await http('GET', '/moneybook/people', { token: t1 })).json.data ?? [];
  const sita = people.find((p) => p.name === 'Sita Devi');
  check(`${size}: the server has Sita Devi with 9826012345`, !!sita && String(sita.mobile).endsWith('9826012345'), JSON.stringify(sita ?? people.map((p) => p.name)));

  // ── Library: a scan opens the book; an unknown barcode adds it ──
  const m2 = freshMobile();
  let t2 = await apiSignIn(m2);
  const made = await http('POST', '/tenants', { token: t2, key: `t-${m2}`, body: { name: 'Vidya Library', apps: ['library'], state_code: '23' } });
  t2 = (await http('POST', '/auth/switch-tenant', { token: t2, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? t2;
  for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token: t2, body: { onboarding_step: step } });
  const me = (await http('GET', '/auth/me', { token: t2 })).json.data;
  await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token: t2, body: { is_default: true, primary_app: 'library' } });
  const seeded = await http('POST', '/library/books', { token: t2, key: `b-${m2}`, body: { title: 'Lucent GK', author: '', copies: 2, code: `978${m2.slice(-7)}` } });
  check(`${size} seed: a book with a barcode`, seeded.status === 201, JSON.stringify(seeded.json?.error ?? '').slice(0, 160));
  await signIn(m2);
  tap((await waitId('tab-more', 30000)).hit);
  tap((await waitId('more-books', 10000)).hit);
  const scanBtn = await waitId('books-scan', 15000);
  check(`${size}: Books has a scan button`, !!scanBtn.hit);
  fits(`${size} books`, w);
  leave('e2e-scan.txt', `978${m2.slice(-7)}`);
  tap(scanBtn.hit);
  const opened = await waitId('book-give', 10000);
  check(`${size}: a scan of its barcode opens Lucent GK`, !!opened.hit && texts(dump()).includes('Lucent GK'), texts(dump()).slice(0, 10).join(' | '));
  shot(`scan-book-${size}`);
  shell('input keyevent 4');
  await sleep(1000);
  leave('e2e-scan.txt', `555${m2.slice(-6)}`);
  tap(byId('books-scan', dump()));
  const add = await waitId('book-code', 10000);
  check(`${size}: an unknown barcode opens Add with it filled`, !!add.hit && texts(dump()).includes(`555${m2.slice(-6)}`), texts(dump()).slice(0, 14).join(' | '));
  fits(`${size} add book`, w);
  shot(`scan-add-${size}`);
  tap(byId('book-title', dump()));
  type('Polity');
  await sleep(600);
  // Back once drops the keyboard (Escape would close the sheet), so Save is in reach.
  if (!byId('book-save', dump())) { shell('input keyevent 4'); await sleep(700); }
  tap((await waitId('book-save', 6000)).hit);
  await sleep(2500);
  const books = (await http('GET', `/library/books?code=555${m2.slice(-6)}`, { token: t2 })).json.data ?? [];
  check(`${size}: the server has the new book with that barcode`, books.length === 1 && books[0].title === 'Polity', JSON.stringify(books));
}
shell('wm size reset');
shell('wm density reset');
const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('contacts and book scan');
