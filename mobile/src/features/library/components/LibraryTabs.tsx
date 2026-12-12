import { memo, useMemo } from 'react';

import { UbTabBar, type UbTab } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useLibraryNav, type LibraryTab } from '../navigation';

/** Dev's Library menu as the phone's tabs: Home, Students, Seats, Fees, More. */
export const LibraryTabs = memo(function LibraryTabsBase() {
  const { t } = useTranslation();
  const nav = useLibraryNav();
  const tabs = useMemo<readonly UbTab<LibraryTab>[]>(
    () => [
      { key: 'home', label: t('library.nav.home'), icon: 'home' },
      { key: 'students', label: t('library.nav.students'), icon: 'users' },
      { key: 'seats', label: t('library.nav.seats'), icon: 'seat' },
      { key: 'fees', label: t('library.nav.fees'), icon: 'cash' },
      { key: 'more', label: t('nav.more'), icon: 'morePlus' },
    ],
    [t]
  );
  return <UbTabBar tabs={tabs} current={nav.tab} onSelect={nav.setTab} />;
});
