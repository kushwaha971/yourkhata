import { back, byId, dump, launch, shot, tap, waitId, sleep } from './lib.mjs';
// The board 5 headers on the running app: a tab screen, an opened screen and a form.
launch(); await waitId('tab-more', 30000); await sleep(1500);
tap(byId('tab-reminders', dump())); await sleep(2500); shot('hdr-tab-reminders');
tap(byId('tab-more', dump())); await waitId('more-apps', 10000); tap(byId('more-apps', dump()));
await waitId('screen-apps', 10000); await sleep(1500); shot('hdr-opened-apps');
tap(byId('apps-add-lending', dump())); await waitId('setup-name', 10000); await sleep(1500); shot('hdr-form');
