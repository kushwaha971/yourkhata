import { memo, useMemo } from 'react';

import { UbTabBar, type UbTab } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useMoneyBookNav, type MoneyBookTab } from '../navigation';

/** The canvas's Money Book tab bar: People, Reminders, Report, Old dues, More. */
export const MoneyBookTabs = memo(function MoneyBookTabsBase() {
  const { t } = useTranslation();
  const nav = useMoneyBookNav();
  const tabs = useMemo<readonly UbTab<MoneyBookTab>[]>(
    () => [
      { key: 'people', label: t('app.tab.people'), icon: 'book' },
      { key: 'reminders', label: t('app.tab.reminders'), icon: 'bell' },
      { key: 'report', label: t('app.tab.report'), icon: 'chart' },
      { key: 'oldDues', label: t('app.tab.oldDues'), icon: 'today' },
      { key: 'more', label: t('app.tab.more'), icon: 'morePlus' },
    ],
    [t]
  );
  return <UbTabBar tabs={tabs} current={nav.tab} onSelect={nav.setTab} />;
});
