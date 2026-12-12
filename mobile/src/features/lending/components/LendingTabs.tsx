import { memo, useMemo } from 'react';

import { UbTabBar, type UbTab } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useLendingNav, type LendingTab } from '../navigation';

/** Dev's Lending menu as the phone's tabs: Today, Loans, Borrowers, More. */
export const LendingTabs = memo(function LendingTabsBase() {
  const { t } = useTranslation();
  const nav = useLendingNav();
  const tabs = useMemo<readonly UbTab<LendingTab>[]>(
    () => [
      { key: 'today', label: t('lending.nav.today'), icon: 'today' },
      { key: 'loans', label: t('lending.nav.loans'), icon: 'loan' },
      { key: 'borrowers', label: t('lending.nav.borrowers'), icon: 'users' },
      { key: 'more', label: t('nav.more'), icon: 'morePlus' },
    ],
    [t]
  );
  return <UbTabBar tabs={tabs} current={nav.tab} onSelect={nav.setTab} />;
});
