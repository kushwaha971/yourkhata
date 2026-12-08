import { useEffect, useState, type ReactElement } from 'react';

import type { UbGreeting } from '../../../design-system/UbScreen';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppSelector } from '../../../store/hooks';
import { unreadCount } from '../../notifications/api/notificationService';

import { BusinessSwitchSheet } from './BusinessSwitchSheet';

/**
 * Every app's home header, alike (owner, 8 Dec): the person's avatar opens
 * their profile, "Good evening, Akash" sits over the app's name in bold with
 * a ▾ that opens the business switcher sheet, and the bell carries the
 * server's unread dot. `refresh` reads the count again (Home passes its data).
 */
export const useGreeting = ({ title, onProfile, onBell, refresh }: { title: string; onProfile: () => void; /** No bell where the server keeps no notifications (the personal Money Book). */ onBell?: () => void; refresh?: unknown }): { greeting: UbGreeting; sheet: ReactElement } => {
  const { t } = useTranslation();
  const session = useAppSelector((s) => s.auth.session);
  const [unread, setUnread] = useState(0);
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    if (!session?.activeTenantId || !onBell) return;
    const c = new AbortController();
    unreadCount(c.signal).then(setUnread).catch(() => undefined);
    return () => c.abort();
  }, [session?.activeTenantId, refresh, onBell === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  // Good morning / afternoon / evening by the shop's clock (IST).
  const hour = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
  const hello = t(hour < 12 ? 'app.home.greeting.morning' : hour < 17 ? 'app.home.greeting.afternoon' : 'app.home.greeting.evening');
  const first = session?.name?.trim().split(/\s+/)[0] ?? '';
  return {
    greeting: {
      testID: 'home-greeting',
      hello: first ? t('app.home.greeting.named', { greeting: hello, name: first }) : hello,
      person: session?.name?.trim() || title || session?.tenants.find((x) => x.id === session.activeTenantId)?.name || '',
      personLabel: t('app.home.openProfile'),
      onPerson: onProfile,
      title,
      titleLabel: t('app.home.switchBusiness'),
      onTitle: () => setSwitching(true),
      bell: onBell ? { label: unread > 0 ? `${t('notifications.bell.label')}, ${unread}` : t('notifications.bell.label'), onPress: onBell, dot: unread > 0, testID: 'home-bell' } : undefined,
    },
    sheet: <BusinessSwitchSheet open={switching} onClose={() => setSwitching(false)} />,
  };
};
