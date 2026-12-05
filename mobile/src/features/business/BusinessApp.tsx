import { useTranslation } from '../../i18n/useTranslation';
import { MoreScreen } from '../moneybook/screens/MoreScreen';
import { PartiesScreen } from '../parties/screens/PartiesScreen';
import { PartyEntryScreen } from '../parties/screens/PartyEntryScreen';
import { PartyScreen } from '../parties/screens/PartyScreen';
import { BillPayScreen } from '../sales/screens/BillPayScreen';
import { BillScreen } from '../sales/screens/BillScreen';
import { NewBillScreen } from '../sales/screens/NewBillScreen';
import { SalesScreen } from '../sales/screens/SalesScreen';

import { BusinessTabs } from './components/BusinessTabs';
import { BusinessNavProvider, useBusinessNav } from './navigation';
import { HomeScreen } from './screens/HomeScreen';
import { WebPartScreen } from './screens/WebPartScreen';

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { t } = useTranslation();
  const { tab, stack, pop } = useBusinessNav();
  const top = stack[stack.length - 1];
  if (top?.name === 'party') return <PartyScreen key={top.id} id={top.id} />;
  if (top?.name === 'partyEntry') return <PartyEntryScreen key={top.id} id={top.id} />;
  if (top?.name === 'bill') return <BillScreen key={top.id} id={top.id} />;
  if (top?.name === 'newBill') return <NewBillScreen key={top.partyId ?? 'walk-in'} partyId={top.partyId} partyName={top.partyName} />;
  if (top?.name === 'billPay') return <BillPayScreen key={top.id} id={top.id} />;
  if (top) return <WebPartScreen key={top.path} part={top.part} path={top.path} onBack={pop} />;
  if (tab === 'sales') return <SalesScreen />;
  if (tab === 'items') return <WebPartScreen key="items" testID="screen-items" part={t('app.btab.items')} path="/items" />;
  if (tab === 'parties') return <PartiesScreen />;
  if (tab === 'more') return <MoreScreen footer={<BusinessTabs />} />;
  return <HomeScreen />;
}

/**
 * The Business app: Home first, with the canvas's five tabs. Sales, Items and
 * Parties used to say honestly that they open on the website until each is built here.
 */
export function BusinessApp(): React.JSX.Element {
  return (
    <BusinessNavProvider>
      <Current />
    </BusinessNavProvider>
  );
}
