import { memo, useMemo } from 'react';

import { UbTabBar, type UbTab } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useBusinessNav, type BusinessTab } from '../navigation';

/** The canvas's Business tab bar: Home, Sales, Items, Parties, More. */
export const BusinessTabs = memo(function BusinessTabsBase() {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const tabs = useMemo<readonly UbTab<BusinessTab>[]>(
    () => [
      { key: 'home', label: t('app.btab.home'), icon: 'home' },
      { key: 'sales', label: t('app.btab.sales'), icon: 'bill' },
      { key: 'items', label: t('app.btab.items'), icon: 'box' },
      { key: 'parties', label: t('app.btab.parties'), icon: 'users' },
      { key: 'more', label: t('app.btab.more'), icon: 'more' },
    ],
    [t]
  );
  return <UbTabBar tabs={tabs} current={nav.tab} onSelect={nav.setTab} />;
});
