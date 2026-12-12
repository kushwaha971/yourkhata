import { byId, byText, dump, launch, shot, tap, waitId, sleep } from './lib.mjs';
// Board 6 A on the running app: a Money Book tab, and the Business's Items tab.
launch(); await waitId('tab-more', 30000); await sleep(1500);
tap(byId('tab-reminders', dump())); await sleep(2500); shot('hdr-a-reminders');
tap(byId('greeting-title', dump())); await sleep(1500); tap(byText('Sharma Kirana Store', dump())); await waitId('tab-items', 20000); await sleep(1500);
tap(byId('tab-items', dump())); await sleep(2500); shot('hdr-a-items');
