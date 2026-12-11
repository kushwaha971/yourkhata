import { NotificationsScreen } from '../notifications/screens/NotificationsScreen';
import { MyProfileScreen } from '../settings/screens/MyProfileScreen';
import { View } from 'react-native';

import { UbListRow } from '../../design-system';
import { useTranslation } from '../../i18n/useTranslation';
import { MoreScreen } from '../moneybook/screens/MoreScreen';
import { LibraryTabs } from './components/LibraryTabs';
import { ImportScreen } from '../imports/screens/ImportScreen';
import { LibraryNavProvider, useLibraryNav } from './navigation';
import { AttendanceScreen, BooksScreen, LibraryExpensesScreen, LibraryMessagesScreen, LibrarySettingsScreen, MoneyScreen } from './screens/LibraryMoreScreens';
import { FeesScreen, SeatsScreen } from './screens/SeatsFeesScreens';
import { StudentScreen, StudentsScreen } from './screens/StudentsScreen';
import { CounterScreen } from './screens/CounterScreen';
import { PosterScreen } from './screens/PosterScreen';
import { LibraryHomeScreen } from './screens/LibraryHomeScreen';

/** Dev's Library menu rows that are not tabs. */
function LibraryParts(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useLibraryNav();
  const rows = [
    { id: 'counter', title: t('library.nav.counter'), icon: 'search' as const },
    { id: 'attendance', title: t('library.nav.attendance'), icon: 'today' as const },
    { id: 'messages', title: t('library.nav.messages'), icon: 'bell' as const },
    { id: 'money', title: t('library.nav.money'), icon: 'chart' as const },
    { id: 'expenses', title: t('library.nav.expenses'), icon: 'cash' as const },
    { id: 'books', title: t('library.nav.books'), icon: 'book' as const },
    { id: 'settings', title: t('library.nav.settings'), icon: 'shield' as const },
  ] as const;
  return (
    <View>
      {rows.map((r, i) => <UbListRow key={r.id} testID={`more-${r.id}`} title={r.title} icon={r.icon} first={i === 0} last={i === rows.length - 1} chevron onPress={() => nav.push({ name: r.id })} />)}
    </View>
  );
}

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab, stack, pop, setTab } = useLibraryNav();
  const top = stack[stack.length - 1];
  if (top?.name === 'profile') return <MyProfileScreen onBack={pop} />;
  if (top?.name === 'notifications') return <NotificationsScreen onBack={pop} />;
  if (top?.name === 'student') return <StudentScreen key={top.id} id={top.id} />;
  if (top?.name === 'counter') return <CounterScreen />;
  if (top?.name === 'poster') return <PosterScreen />;
  if (top?.name === 'attendance') return <AttendanceScreen />;
  if (top?.name === 'messages') return <LibraryMessagesScreen />;
  if (top?.name === 'money') return <MoneyScreen />;
  if (top?.name === 'expenses') return <LibraryExpensesScreen />;
  if (top?.name === 'books') return <BooksScreen />;
  if (top?.name === 'import') return <ImportScreen kind="students" onBack={pop} onDone={() => { pop(); setTab('students'); }} />;
  if (top?.name === 'settings') return <LibrarySettingsScreen />;
  if (tab === 'students') return <StudentsScreen />;
  if (tab === 'seats') return <SeatsScreen />;
  if (tab === 'fees') return <FeesScreen />;
  if (tab === 'more') return <MoreScreen footer={<LibraryTabs />} parts={<LibraryParts />} />;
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
