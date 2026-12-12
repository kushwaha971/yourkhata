import { byId, dump, shot, tap, type, waitId, sleep } from './lib.mjs';
// From Money Book: More › Apps › Add ledger › State, then search it. For the eye.
tap(byId('tab-more', dump())); await waitId('more-apps', 15000);
tap(byId('more-apps', dump())); await waitId('apps-add-lending', 15000); await sleep(800);
tap(byId('apps-add-lending', dump())); await waitId('setup-state', 10000); await sleep(1000);
tap(byId('setup-state', dump())); await sleep(1500); shot('look-picker');
tap(byId('setup-state-search', dump())); type('ut'); await sleep(1200); shot('look-picker-search');
