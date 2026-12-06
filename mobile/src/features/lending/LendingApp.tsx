import { MoreScreen } from '../moneybook/screens/MoreScreen';
import { LendingTabs } from './components/LendingTabs';
import { LendingNavProvider, useLendingNav } from './navigation';
import { TodayScreen } from './screens/TodayScreen';

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab } = useLendingNav();
  if (tab === 'more') return <MoreScreen footer={<LendingTabs />} />;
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
