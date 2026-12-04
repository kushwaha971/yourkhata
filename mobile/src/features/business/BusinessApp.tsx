import { useTranslation } from '../../i18n/useTranslation';
import { MoreScreen } from '../moneybook/screens/MoreScreen';

import { BusinessTabs } from './components/BusinessTabs';
import { BusinessNavProvider, useBusinessNav } from './navigation';
import { HomeScreen } from './screens/HomeScreen';
import { WebPartScreen } from './screens/WebPartScreen';

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { t } = useTranslation();
  const { tab, stack, pop } = useBusinessNav();
  const top = stack[stack.length - 1];
  if (top) return <WebPartScreen key={top.path} part={top.part} path={top.path} onBack={pop} />;
  if (tab === 'sales') return <WebPartScreen key="sales" testID="screen-sales" part={t('app.btab.sales')} path="/sales/invoices" />;
  if (tab === 'items') return <WebPartScreen key="items" testID="screen-items" part={t('app.btab.items')} path="/items" />;
  if (tab === 'parties') return <WebPartScreen key="parties" testID="screen-parties" part={t('app.btab.parties')} path="/parties" />;
  if (tab === 'more') return <MoreScreen footer={<BusinessTabs />} />;
  return <HomeScreen />;
}

/**
 * The Business app: Home first, with the canvas's five tabs. Sales, Items and
 * Parties say honestly that they open on the website until each is built here.
 */
export function BusinessApp(): React.JSX.Element {
  return (
    <BusinessNavProvider>
      <Current />
    </BusinessNavProvider>
  );
}
