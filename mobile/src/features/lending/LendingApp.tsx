import { NotificationsScreen } from '../notifications/screens/NotificationsScreen';
import { MyProfileScreen } from '../settings/screens/MyProfileScreen';
import { View } from 'react-native';

import { UbListRow } from '../../design-system';
import { useTranslation } from '../../i18n/useTranslation';
import { MoreScreen } from '../moneybook/screens/MoreScreen';
import { LendingTabs } from './components/LendingTabs';
import { ImportScreen } from '../imports/screens/ImportScreen';
import { LendingNavProvider, useLendingNav } from './navigation';
import { BorrowerScreen, BorrowersScreen } from './screens/BorrowersScreen';
import { NewLoanScreen } from './screens/NewLoanScreen';
import { LendingMessagesScreen, LendingSettingsScreen, RoutesScreen } from './screens/LendingMoreScreens';
import { LoanScreen } from './screens/LoanScreen';
import { LoansScreen } from './screens/LoansScreen';
import { TodayScreen } from './screens/TodayScreen';

/** Dev's Lending menu rows that are not tabs: Routes, Messages, Lending settings. */
function LendingParts(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useLendingNav();
  const rows = [
    { id: 'routes', title: t('lending.nav.routes'), icon: 'route' as const, go: { name: 'routes' as const } },
    { id: 'messages', title: t('lending.nav.messages'), icon: 'bell' as const, go: { name: 'messages' as const } },
    { id: 'settings', title: t('lending.nav.settings'), icon: 'shield' as const, go: { name: 'settings' as const } },
  ];
  return (
    <View>
      {rows.map((r, i) => <UbListRow key={r.id} testID={`more-${r.id}`} title={r.title} icon={r.icon} first={i === 0} last={i === rows.length - 1} chevron onPress={() => nav.push(r.go)} />)}
    </View>
  );
}

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab, stack, pop, setTab } = useLendingNav();
  const top = stack[stack.length - 1];
  if (top?.name === 'profile') return <MyProfileScreen onBack={pop} />;
  if (top?.name === 'notifications') return <NotificationsScreen onBack={pop} />;
  if (top?.name === 'import') return <ImportScreen kind="loans" onBack={pop} onDone={() => { pop(); setTab('loans'); }} />;
  if (top?.name === 'loan') return <LoanScreen key={top.id} id={top.id} />;
  if (top?.name === 'borrower') return <BorrowerScreen key={top.id} id={top.id} />;
  if (top?.name === 'newLoan') return <NewLoanScreen borrowerId={top.borrowerId} />;
  if (top?.name === 'routes') return <RoutesScreen />;
  if (top?.name === 'messages') return <LendingMessagesScreen />;
  if (top?.name === 'settings') return <LendingSettingsScreen />;
  if (tab === 'borrowers') return <BorrowersScreen />;
  if (tab === 'loans') return <LoansScreen />;
  if (tab === 'more') return <MoreScreen footer={<LendingTabs />} parts={<LendingParts />} />;
  return <TodayScreen />;
}

/**
 * The Lending app (dev's Loans & Collections): Today's round first, with
 * Loans, Borrowers and More as tabs and a stack for a loan, a borrower, a
 * new loan, routes, messages and settings.
 */
export function LendingApp(): React.JSX.Element {
  return (
    <LendingNavProvider>
      <Current />
    </LendingNavProvider>
  );
}
