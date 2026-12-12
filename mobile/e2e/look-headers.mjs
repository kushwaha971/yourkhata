import { byId, dump, shot, tap, waitId, sleep } from './lib.mjs';
// Run after apps.mjs leaves the app on Library Home: the tab headers and a form footer, for the eye.
tap(byId('tab-seats', dump())); await sleep(2500); shot('look-seats');
tap(byId('tab-students', dump())); await sleep(2500); shot('look-students');
tap(byId('tab-more', dump())); await waitId('more-apps', 10000); tap(byId('more-apps', dump()));
await waitId('screen-apps', 10000); await sleep(1500); tap(byId('apps-add-lending', dump()));
await waitId('screen-setup-shop', 10000); await sleep(1500); shot('look-form-footer');
