import { NotificationsScreen } from '../notifications/screens/NotificationsScreen';
import { MyProfileScreen } from '../settings/screens/MyProfileScreen';
import { useMoneyBookNav, MoneyBookNavProvider } from './navigation';
import { AddPersonScreen } from './screens/AddPersonScreen';
import { EntryScreen } from './screens/EntryScreen';
import { MoreScreen } from './screens/MoreScreen';
import { OldDuesScreen } from './screens/OldDuesScreen';
import { PeopleScreen } from './screens/PeopleScreen';
import { PersonScreen } from './screens/PersonScreen';
import { RemindersScreen } from './screens/RemindersScreen';
import { ReportScreen } from './screens/ReportScreen';

/** The screen on top: the last pushed one, else the current tab. */
function Current(): React.JSX.Element {
  const { tab, stack, pop } = useMoneyBookNav();
  const top = stack[stack.length - 1];
  if (top?.name === 'profile') return <MyProfileScreen onBack={pop} />;
  if (top?.name === 'notifications') return <NotificationsScreen onBack={pop} />;
  if (top?.name === 'person') return <PersonScreen key={top.id} id={top.id} />;
  if (top?.name === 'entry') return <EntryScreen personId={top.personId} kind={top.kind} replace={top.replace} />;
  if (top?.name === 'addPerson') return <AddPersonScreen initialName={top.name0} edit={top.edit} />;
  if (top?.name === 'personReport') return <ReportScreen person={{ id: top.id, name: top.personName }} />;
  if (tab === 'reminders') return <RemindersScreen />;
  if (tab === 'report') return <ReportScreen />;
  if (tab === 'oldDues') return <OldDuesScreen />;
  if (tab === 'more') return <MoreScreen />;
  return <PeopleScreen />;
}

/** The Money Book app: its five tabs and the screens pushed over them. */
export function MoneyBookApp({ initialTab }: Readonly<{ initialTab?: 'reminders' }> = {}): React.JSX.Element {
  return (
    <MoneyBookNavProvider initialTab={initialTab}>
      <Current />
    </MoneyBookNavProvider>
  );
}
