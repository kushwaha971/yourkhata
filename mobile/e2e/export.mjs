#!/usr/bin/env node
/**
 * Export, against the live API (IMP-02): the phone's Export icon on Bills,
 * Items and Customers asks the server for the list's CSV with the screen's own
 * filters — the request must reach the server and be answered 200 with a CSV
 * (dev's 406 lesson: Accept must name text/csv) — and Android's share sheet
 * opens with it. The file the server made is read back and must carry the
 * seeded bill, item and customer. Both sizes; the header's extra icon must not
 * push anything off a small phone.
 *
 *   node e2e/export.mjs
 */
import {
  API, apiSignIn, back, byId, check, clearLogcat, dump, finish, freshMobile, http, jsErrors, launch, markLog, otpFor, overflow,
  requestsSince, reset, screenSize, shell, shot, sleep, tap, texts, type, waitFor, waitId, waitText,
} from './lib.mjs';

const today = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const units = (await http('GET', '/units', { token })).json.data ?? [];
const bag = units.find((u) => u.code === 'BAG') ?? units[0];
const cement = (await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Ambuja Cement 50 kg', unit_id: bag.id, selling_price: '395.00', purchase_price: '300.00', tax_code: 'GST18', opening_stock: { qty: '100', unit_cost: '300.00', as_of: today } } })).json.data;
await http('POST', '/parties', { token, key: `p-${mobile}`, body: { name: 'Mehta Builders', is_customer: true, is_supplier: false } });
const draft = (await http('POST', '/sales/invoices', { token, key: `d-${mobile}`, body: { document_date: today, lines: [{ item_id: cement.id, qty: '10' }] } })).json.data;
const issued = (await http('POST', `/sales/invoices/${draft.id}/issue`, { token, key: `s-${mobile}`, body: { version: draft.version, payment: { payment_date: today, mode_breakup: [{ mode: 'cash', amount: draft.grand_total }] } } })).json.data;
const me = (await http('GET', '/auth/me', { token })).json.data;
await http('PATCH', `/memberships/${me.tenants[0].membership_id}`, { token, body: { is_default: true, primary_app: 'shop' } });
check('seed: an issued bill', !!issued?.number, JSON.stringify(issued).slice(0, 200));

/** The CSV the server makes for a request the phone sent, fetched again with the same query. */
const csvOf = async (pathWithQuery) =>
  (await fetch(`${API}${pathWithQuery.replace(/^\/api\/v1/, '')}`, { headers: { Authorization: `Bearer ${token}`, 'X-Client': 'api', Accept: 'text/csv, application/json' } })).text();
/** Android's share sheet has the focus (ChooserActivity), not the app. */
const chooserUp = () => /Chooser|ResolverActivity|intentresolver/.test(shell('dumpsys window | grep mCurrentFocus'));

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

const exportFrom = async (label, tab, screenId, path, mustHave) => {
  tap((await waitId(tab, 10000)).hit);
  await waitId(screenId, 15000);
  await sleep(1500);
  const { w } = screenSize();
  check(`${label}: header fits`, overflow(dump(), w).length === 0, overflow(dump(), w).map((n) => n.id || n.text).join(','));
  markLog();
  tap((await waitId('list-export', 8000)).hit);
  const r = await waitFor(() => requestsSince().find((q) => q.method === 'GET' && q.path.startsWith(path) && /format=csv/.test(q.path)), { timeout: 15000 });
  const req = requestsSince().find((q) => q.method === 'GET' && q.path.startsWith(path) && /format=csv/.test(q.path));
  if (req?.status === 429) {
    // The server's export budget (the party list's is small, and this run spends it): the phone must say so in the server's words.
    const said = await waitFor((n) => texts(n).some((x) => /Too many requests/.test(x)), { timeout: 6000 });
    check(`${label}: over the server's export budget, the phone says so`, !!said.hit, texts(dump()).slice(0, 10).join(' | '));
    return;
  }
  check(`${label}: the CSV request reached the server, 200`, !!r.hit && req?.status === 200, JSON.stringify(requestsSince().slice(-4)));
  const up = await waitFor(chooserUp, { timeout: 10000 });
  check(`${label}: the share sheet opened`, !!up.hit, texts(dump()).slice(0, 8).join(' | '));
  const file = shell('run-as in.yourkhata.app sh -c "ls cache/exports && head -c 200 cache/exports/*.csv"');
  check(`${label}: a .csv FILE was shared, with the server's rows`, /\.csv/.test(file) && file.includes(mustHave), file.slice(0, 160));
  shot(`export-${label.toLowerCase()}-${w}`);
  back();
  await sleep(800);
  if (!byId(screenId, dump())) back();
  if (req) {
    const csv = await csvOf(req.path);
    check(`${label}: the server's CSV carries "${mustHave}"`, csv.includes(mustHave), csv.slice(0, 160));
  }
};

for (const size of ['1080x2400', '720x1280']) {
  shell(`wm size ${size}`);
  if (size === '720x1280') shell('wm density 320');
  else shell('wm density reset');
  await signIn();
  await exportFrom('Bills', 'tab-sales', 'screen-sales', '/api/v1/sales/invoices', issued?.number ?? 'INV');
  await exportFrom('Items', 'tab-items', 'screen-items', '/api/v1/items', 'Ambuja Cement');
  await exportFrom('Customers', 'tab-parties', 'screen-parties', '/api/v1/parties', 'Mehta Builders');
}
shell('wm size reset');
shell('wm density reset');

const errors = jsErrors();
check('no crash or JS error', errors.length === 0, errors.slice(0, 2).join(' | '));
finish('export');
