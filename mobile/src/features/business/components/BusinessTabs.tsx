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
      { key: 'home', label: t('nav.tab.home'), icon: 'home' },
      { key: 'sales', label: t('nav.invoices'), icon: 'bill' },
      { key: 'items', label: t('nav.items'), icon: 'box' },
      { key: 'parties', label: t('nav.tab.parties'), icon: 'users' },
      { key: 'more', label: t('nav.more'), icon: 'morePlus' },
    ],
    [t]
  );
  return <UbTabBar tabs={tabs} current={nav.tab} onSelect={nav.setTab} />;
});
