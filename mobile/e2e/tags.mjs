#!/usr/bin/env node
/**
 * Tags (dev's /parties/tags, PTY-05 FR-7), against the live API: opened from
 * Customers, each tag's contact count read back from GET /parties/tags, the
 * count opens Customers filtered by that tag (the request carries `tag=`), a
 * new tag is made, a rename onto a taken name is turned into a merge, and the
 * delete confirmation states the server's own count. English on a large phone,
 * Hindi on a small one; nothing may run off the screen.
 *
 *   node e2e/tags.mjs
 */
import {
  apiSignIn, byId, check, clearLogcat, dump, finish, freshMobile, hideKeyboard, http, jsErrors, launch, markLog, otpFor, overflow,
  requestsSince, reset, screenSize, shell, shot, sleep, tap, texts, type, typeInto, waitFor, waitId, waitText,
} from './lib.mjs';

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const party = async (name) => (await http('POST', '/parties', { token, key: `p-${name}-${mobile}`, body: { name, is_customer: true, is_supplier: false } })).json.data;
const a = await party('Mehta Builders');
const b = await party('Sharma Traders');
await party('Kumar Stores');
await http('POST', '/parties/tags/bulk', { token, body: { party_ids: [a.id, b.id], tag_names: ['Route 2'], mode: 'add' } });
await http('POST', '/parties/tags/bulk', { token, body: { party_ids: [a.id], tag_names: ['Camp Area'], mode: 'add' } });
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
const tags = async () => (await http('GET', '/parties/tags', { token })).json.data ?? [];
check('seed: Route 2 on two, Camp Area on one', (await tags()).find((x) => x.name === 'Route 2')?.party_count === 2);

let lastCodeAt = 0;
const signIn = async () => {
  reset();
  clearLogcat();
  launch();
  await waitId('login-mobile', 180000);
  tap(byId('login-mobile', dump()));
  type(mobile.slice(3));
  await sleep(Math.max(0, 61000 - (Date.now() - lastCodeAt)));
  markLog();
  tap(byId('login-send', dump()));
  lastCodeAt = Date.now();
  await waitText('Enter the code', 15000);
  tap(byId('login-code', dump()));
  type(await otpFor(mobile));
  return waitId('screen-business-home', 30000);
};
const openTags = async () => {
  tap((await waitId('tab-parties', 10000)).hit);
  tap((await waitId('parties-tags', 10000)).hit);
  return waitId('tags-list', 15000);
};
const rowMore = (name) => {
  const nodes = dump();
  const row = nodes.find((n) => n.id === 'tag-row' && (n.desc ?? '').includes(name));
  return nodes.find((n) => n.id === 'tag-more' && row && n.y1 >= row.y1 - 2 && n.y2 <= row.y2 + 2);
};

for (const [size, hi] of [['1080x2400', false], ['720x1280', true]]) {
  shell(`wm size ${size}`);
  shell(hi ? 'wm density 320' : 'wm density reset');
  
  await signIn();
  const { w } = screenSize();
  check(`${size}: Tags opens from Customers`, !!(await openTags()).hit);
  const server = await tags();
  const route = server.find((x) => x.name === 'Route 2');
  const t0 = texts(dump());
  check(`${size}: Route 2's count is the server's (${route?.party_count})`, t0.some((x) => x.includes(String(route?.party_count)) && /contacts|संपर्क/.test(x)), t0.join(' | ').slice(0, 300));
  check(`${size}: the ceiling is stated`, t0.some((x) => x.includes(`${server.length}`) && x.includes('200')));
  check(`${size}: nothing off the screen`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.text || n.id).join(','));
  shot(`tags-list-${size}${hi ? '-hi' : ''}`);

  // The count opens Customers, filtered by the tag, on the network.
  markLog();
  const routeRow = dump().find((n) => n.id === 'tag-row' && (n.desc ?? '').includes('Route 2'));
  tap(routeRow);
  const req = await waitFor(() => requestsSince().find((r) => r.path.startsWith('/api/v1/parties?') && /tag=Route(%20|\+)2/.test(r.path)), { timeout: 10000 });
  check(`${size}: Customers asked for tag=Route 2`, !!req.hit, JSON.stringify(requestsSince().slice(-3)));
  await sleep(1500);
  const names = texts(dump());
  check(`${size}: only the tagged contacts show`, names.includes('Mehta Builders') && names.includes('Sharma Traders') && !names.includes('Kumar Stores'), names.join(' | ').slice(0, 300));
  shot(`tags-filtered-${size}${hi ? '-hi' : ''}`);

  if (!hi) {
    // New tag, then rename it onto a taken name: offered as a merge.
    await openTags();
    tap((await waitId('tags-new', 8000)).hit);
    await typeInto('tag-name', 'Old Route');
    shell('input keyevent 66'); // Done saves (Escape would close the sheet)
    await sleep(2500);
    const old = (await tags()).find((x) => x.name === 'Old Route');
    check('a new tag reached the server', !!old);
    tap(rowMore('Old Route'));
    tap((await waitId('tag-rename', 6000)).hit);
    tap((await waitId('tag-name', 6000)).hit);
    shell('input keyevent 123');
    for (let i = 0; i < 12; i++) shell('input keyevent 67');
    type('Route 2');
    shell('input keyevent 66');
    const offer = await waitId('tag-merge-instead', 8000);
    check('a rename onto Route 2 offers Merge', !!offer.hit, texts(dump()).slice(0, 10).join(' | '));
    shot('tags-merge-offer');
    tap(offer.hit);
    await sleep(2500);
    const after = await tags();
    check('merged: Old Route is gone, Route 2 kept', !after.some((x) => x.name === 'Old Route') && after.some((x) => x.name === 'Route 2'));

    // Delete states the server's own count.
    tap(rowMore('Camp Area'));
    tap((await waitId('tag-delete', 6000)).hit);
    const body = await waitFor((n) => texts(n).some((x) => /1 contact/.test(x)), { timeout: 8000 });
    check('delete says it is on 1 contact (the server\'s count)', !!body.hit, texts(dump()).slice(0, 10).join(' | '));
    tap((await waitId('tag-delete-confirm', 5000)).hit);
    await sleep(2500);
    check('Camp Area deleted on the server; Mehta stays', !(await tags()).some((x) => x.name === 'Camp Area') && (await http('GET', `/parties/${a.id}`, { token })).status === 200);
  }
}
shell('wm size reset');
shell('wm density reset');
await http('PATCH', '/auth/me', { token, body: { locale: 'en' } });

const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('tags');
