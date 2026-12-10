/**
 * Two editors, one draft, against the live API: the refusal the phone's bill
 * editor turns into "Draft changed elsewhere" (Keep mine / Use server version).
 * A draft is saved from "the website" (a PATCH at its version), then "the
 * phone" saves at the version it read: the server must answer 409
 * `stale_version` with `current_version`, and Keep mine — a save at that
 * version — must go through.
 *
 *   node e2e/stale-draft.mjs
 */
import { apiSignIn, check, finish, freshMobile, http } from './lib.mjs';

const mobile = freshMobile();
let token = await apiSignIn(mobile);
const made = await http('POST', '/tenants', { token, key: `t-${mobile}`, body: { name: 'Patel Hardware', business_type: 'hardware', state_code: '23' } });
token = (await http('POST', '/auth/switch-tenant', { token, body: { tenant_id: made.json.data?.tenant?.id } })).json.data?.access_token ?? token;
for (const step of [2, 3, 4]) await http('PATCH', '/tenants/current', { token, body: { onboarding_step: step } });
const item = (await http('POST', '/items', { token, key: `i-${mobile}`, body: { name: 'Ambuja Cement 50 kg', selling_price: '380.00', unit_code: 'NOS' } })).json.data;
check('seed: an item', !!item?.id, '');
const draft = (await http('POST', '/sales/invoices', { token, key: `d-${mobile}`, body: { lines: [{ item_id: item.id, qty: '1' }] } })).json.data;
check('seed: a draft bill', !!draft?.id && typeof draft.version === 'number', JSON.stringify(draft ?? {}).slice(0, 160));
const read = draft.version;

// "The website" saves first.
const web = await http('PATCH', `/sales/invoices/${draft.id}`, { token, body: { version: read, lines: [{ item_id: item.id, qty: '2' }] } });
check('the other device saves the draft', web.status === 200, `${web.status}`);

// "The phone" saves at the version it read.
const phone = await http('PATCH', `/sales/invoices/${draft.id}`, { token, body: { version: read, lines: [{ item_id: item.id, qty: '3' }] } });
const err = phone.json?.error ?? {};
check('the phone\'s save is refused as stale_version (409)', phone.status === 409 && err.code === 'stale_version', `${phone.status} ${err.code}`);
const current = Number(err.details?.current_version);
check('the refusal names the current version', current === web.json.data?.version, `${err.details?.current_version} vs ${web.json.data?.version}`);

// Keep mine: save again at that version.
const keep = await http('PATCH', `/sales/invoices/${draft.id}`, { token, body: { version: current, lines: [{ item_id: item.id, qty: '3' }] } });
const after = (await http('GET', `/sales/invoices/${draft.id}`, { token })).json.data;
check('Keep mine saves over it: the server has 3', keep.status === 200 && Number(after?.lines?.[0]?.qty) === 3, `${keep.status} ${after?.lines?.[0]?.qty}`);
finish('stale draft');
