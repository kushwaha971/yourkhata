import { MoreScreen } from '../moneybook/screens/MoreScreen';
import { LendingTabs } from './components/LendingTabs';
import { LendingNavProvider, useLendingNav } from './navigation';
import { LoanScreen } from './screens/LoanScreen';
import { LoansScreen } from './screens/LoansScreen';
import { TodayScreen } from './screens/TodayScreen';

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab, stack } = useLendingNav();
  const top = stack[stack.length - 1];
  if (top?.name === 'loan') return <LoanScreen key={top.id} id={top.id} />;
  if (tab === 'loans') return <LoansScreen />;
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
