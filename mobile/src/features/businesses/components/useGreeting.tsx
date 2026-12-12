import { useEffect, useState, type ReactElement } from 'react';
import { AppState } from 'react-native';

import type { UbGreeting } from '../../../design-system/UbScreen';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppActive } from '../../../hooks/useAppActive';
import { useAppSelector } from '../../../store/hooks';
import { unreadCount } from '../../notifications/api/notificationService';

import { BusinessSwitchSheet } from './BusinessSwitchSheet';

/**
 * Every app's home header, alike (owner, 8 Dec): the person's avatar opens
 * their profile, "Good evening, Akash" sits over the app's name in bold with
 * a ▾ that opens the business switcher sheet, and the bell carries the
 * server's unread dot. `refresh` reads the count again (Home passes its data).
 */
/** The website's POLL_MS: one small request a minute while the app is open in front. */
export const POLL_MS = 60_000;

export const useGreeting = ({ title, onProfile, onBell, refresh }: { title: string; onProfile: () => void; /** No bell where the server keeps no notifications (the personal Money Book). */ onBell?: () => void; refresh?: unknown }): { greeting: UbGreeting; sheet: ReactElement } => {
  const { t } = useTranslation();
  const session = useAppSelector((s) => s.auth.session);
  const [unread, setUnread] = useState(0);
  const [switching, setSwitching] = useState(false);
  // The website's bell (NTF-01 FR-8): read again every minute while the app is in front, and on coming back to it.
  const [tick, setTick] = useState(0);
  useAppActive(() => setTick((n) => n + 1));
  useEffect(() => {
    if (!onBell) return undefined;
    const timer = setInterval(() => AppState.currentState === 'active' && setTick((n) => n + 1), POLL_MS);
    return () => clearInterval(timer);
  }, [onBell === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!session?.activeTenantId || !onBell) return;
    const c = new AbortController();
    unreadCount(c.signal).then(setUnread).catch(() => undefined);
    return () => c.abort();
  }, [session?.activeTenantId, refresh, tick, onBell === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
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
      // The business the ▾ switches; a screen that names its page itself passes '' and gets the business.
      title: title || session?.tenants.find((x) => x.id === session.activeTenantId)?.name || '',
      titleLabel: t('app.home.switchBusiness'),
      onTitle: () => setSwitching(true),
      bell: onBell ? { label: unread > 0 ? `${t('notifications.bell.label')}, ${unread}` : t('notifications.bell.label'), onPress: onBell, dot: unread > 0, testID: 'home-bell' } : undefined,
    },
    sheet: <BusinessSwitchSheet open={switching} onClose={() => setSwitching(false)} />,
  };
};
