import { byId, byText, dump, shot, tap, waitId, sleep, scrollToId } from './lib.mjs';
// From the Apps page: open the Business, then Settings › Shop features, and photograph its switches.
tap(byText('Sharma Kirana Store', dump())); await waitId('tab-more', 20000); await sleep(1500);
tap(byId('tab-more', dump())); await sleep(1500);
tap((await scrollToId('more-shop-features')).hit); await sleep(3000);
shot('look-toggle');
