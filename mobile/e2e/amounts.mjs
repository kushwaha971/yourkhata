#!/usr/bin/env node
/**
 * No amount is ever cut (owner, 10 Dec). A Money Book with crore-sized figures
 * and a long name: the People list, the tiles, the person's page and its rows,
 * and the amount pad at its longest. Every figure must be on screen in full —
 * its node inside the screen and no "…" in what is drawn. Both sizes, with
 * screenshots to LOOK at, because an ellipsis is drawn, not announced.
 *
 *   node e2e/amounts.mjs
 */
import { apiSignIn, byId, byText, check, dump, finish, freshMobile, http, launch, otpFor, overflow, reset, rupees, screenSize, shell, shot, sleep, tap, texts, type, waitId, waitText, clearLogcat } from './lib.mjs';

const SIZES = [{ size: '1080x2400' }, { size: '720x1280', density: 320 }];
for (const { size, density } of SIZES) {
  shell(`wm size ${size}`);
  shell(density ? `wm density ${density}` : 'wm density reset');
  const { w: W } = screenSize();
  const at = `@ ${size}`;
  const mobile = freshMobile();
  const token = await apiSignIn(mobile);
  const p = (await http('POST', '/moneybook/people', { token, key: `p-${mobile}`, body: { name: 'Shri Ramchandra Prasad Vishwakarma Traders', mobile: '9826044556' } })).json.data;
  await http('POST', `/moneybook/people/${p.id}/entries`, { token, key: `a-${mobile}`, body: { kind: 'gave', amount: '98765432.10', note: 'Building material for the whole season' } });
  await http('POST', `/moneybook/people/${p.id}/entries`, { token, key: `b-${mobile}`, body: { kind: 'got', amount: '1234567.89', note: '' } });
  const bal = (await http('GET', `/moneybook/people/${p.id}`, { token })).json.data.balance;
  const fits = (label) => {
    const over = overflow(dump(), W);
    check(`${label}: nothing past the screen ${at}`, over.length === 0, over.map((n) => n.text || n.id).join(', '));
  };
  reset(); clearLogcat(); launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump())); type(mobile.slice(3));
  await sleep(61000);
  tap(byId('login-send', dump()));
  await waitText('Enter the code', 15000);
  const code = await otpFor(mobile);
  tap(byId('login-code', dump())); type(code);
  await waitText(rupees(bal), 30000);
  await sleep(1500);
  check(`People shows ${rupees(bal)} in full ${at}`, texts(dump()).some((x) => x.includes(rupees(bal))));
  fits('People'); shot(`amounts-people-${size}`);
  tap(byText('Shri Ramchandra Prasad Vishwakarma Traders', dump()) ?? dump().find((n) => n.text?.startsWith('Shri Ramchandra')));
  await waitId('person-balance', 15000);
  await sleep(800);
  check(`the person's page shows the balance and both entries in full ${at}`, [rupees(bal), rupees('98765432.10'), rupees('1234567.89')].every((s) => texts(dump()).some((x) => x.includes(s))), texts(dump()).join(' | ').slice(0, 300));
  // The row's line under a long note carries the balance after it: it must be whole, not "₹9,87,…".
  const subs = dump().filter((n) => n.text?.includes('Balance ₹'));
  check(`every "Balance ₹…" line is drawn whole ${at}`, subs.length === 2 && subs.every((n) => n.text.includes(rupees('98765432.10')) || n.text.includes(rupees(bal))), subs.map((n) => n.text).join(' | '));
  fits('person page'); shot(`amounts-person-${size}`);
  tap(byId('person-gave', dump()));
  await waitId('key-9', 8000);
  for (const k of '999999999') tap(byId(`key-${k}`, dump()));
  tap(byId('key-dot', dump())); tap(byId('key-9', dump())); tap(byId('key-9', dump()));
  await sleep(500);
  check(`the amount pad shows its longest, ₹9999999.99, whole ${at}`, byId('entry-amount', dump())?.text === '₹9999999.99', byId('entry-amount', dump())?.text);
  fits('amount pad'); shot(`amounts-pad-${size}`);
  shell('input keyevent KEYCODE_BACK');
}
shell('wm size reset'); shell('wm density reset');
finish('mobile amounts in full');
