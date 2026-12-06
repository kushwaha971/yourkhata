import { MoreScreen } from '../moneybook/screens/MoreScreen';
import { LibraryTabs } from './components/LibraryTabs';
import { LibraryNavProvider, useLibraryNav } from './navigation';
import { StudentScreen, StudentsScreen } from './screens/StudentsScreen';
import { LibraryHomeScreen } from './screens/LibraryHomeScreen';

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab, stack } = useLibraryNav();
  const top = stack[stack.length - 1];
  if (top?.name === 'student') return <StudentScreen key={top.id} id={top.id} />;
  if (tab === 'students') return <StudentsScreen />;
  if (tab === 'more') return <MoreScreen footer={<LibraryTabs />} />;
  return <LibraryHomeScreen />;
}

/**
 * The Library app (dev's study library): Home first, with Students, Seats
 * and Fees as tabs, More for attendance, messages, money, expenses, books and
 * settings, and a stack for a student.
 */
export function LibraryApp(): React.JSX.Element {
  return (
    <LibraryNavProvider>
      <Current />
    </LibraryNavProvider>
  );
}
