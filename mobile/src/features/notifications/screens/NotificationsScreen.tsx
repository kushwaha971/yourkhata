import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbListRow, UbScreen, UbSkeleton } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { listNotifications, markAllRead, markRead, type NotificationRow } from '../api/notificationService';

/** "just now", "12 min ago", "3 h ago", then the date: dev's `notifications.time.*`. */
const when = (iso: string, t: (k: string, v?: Record<string, string | number>) => string, today: string): string => {
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(mins)) return '';
  if (mins < 1) return t('notifications.time.justNow');
  if (mins < 60) return t('notifications.time.minutes', { count: mins });
  if (mins < 24 * 60) return t('notifications.time.hours', { count: Math.floor(mins / 60) });
  return shortDate(iso.slice(0, 10), today);
};

/**
 * Notifications, dev's `/notifications`: what needs the merchant — payments
 * due, low stock, a download ready — newest first, unread ones marked. A tap
 * marks it read and opens the screen it is about (the server's route, the
 * phone's own screen where it has one). The words are the server's.
 */
/** `onOpen` opens a notification's screen in the app showing it; without one, a tap only marks it read. */
export function NotificationsScreen({ onBack, onOpen }: Readonly<{ onBack: () => void; onOpen?: (path: string, title: string) => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const today = todayIst();
  const [rows, setRows] = useState<NotificationRow[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback((cursor: string | null = null, signal?: AbortSignal) => {
    setLoading(true);
    listNotifications(cursor, signal)
      .then((page) => {
        setRows((r) => (cursor ? [...(r ?? []), ...page.rows] : page.rows));
        setNext(page.next);
        setFailed(null);
      })
      .catch((thrown) => {
        if (!signal?.aborted) setFailed(toApiError(thrown).status === 0 ? 'offline' : 'error');
      })
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(null, c.signal);
    return () => c.abort();
  }, [load]);

  const tap = (row: NotificationRow) => {
    if (!row.isRead) {
      setRows((r) => (r ?? []).map((x) => (x.id === row.id ? { ...x, isRead: true } : x)));
      void markRead(row.id).catch(() => undefined);
    }
    if (onOpen && row.route !== '/notifications') onOpen(row.route, row.title);
  };
  const unread = (rows ?? []).some((r) => !r.isRead);

  const body = (() => {
    if (!rows && failed)
      return (
        <UbEmptyState
          testID="notifications-error"
          icon="wifi"
          tone="give"
          alert
          title={t('notifications.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'notifications.error.body')}
          action={
            <UbButton testID="notifications-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!rows) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    if (!rows.length) return <UbEmptyState testID="notifications-empty" icon="bell" tone="muted" title={t('notifications.empty')} description={t('notifications.emptyHint')} />;
    return (
      <>
        <View>
          {rows.map((row, i) => (
            <UbListRow
              key={row.id}
              testID={row.isRead ? 'notification-row' : 'notification-row-unread'}
              icon="bell"
              tone={row.isRead ? 'ink' : 'teal'}
              title={row.title}
              sub={when(row.createdAt, t, today)}
              note={row.body || undefined}
              chevron={!!onOpen && row.route !== '/notifications'}
              first={i === 0}
              last={i === rows.length - 1}
              onPress={() => tap(row)}
              accessibilityLabel={[row.isRead ? null : t('notifications.unreadDot'), row.title, row.body].filter(Boolean).join(', ')}
            />
          ))}
        </View>
        {next ? (
          <UbButton testID="notifications-older" variant="outline" fullWidth busy={loading} onPress={() => load(next)}>
            {t('notifications.loadOlder')}
          </UbButton>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-notifications"
      kind="pushed"
      title={t('notifications.title')}
      back={{ label: t('app.common.back'), onPress: onBack, testID: 'notifications-back' }}
      action={
        unread
          ? {
              label: t('notifications.markAllRead'),
              testID: 'notifications-read-all',
              onPress: () => {
                setRows((r) => (r ?? []).map((x) => ({ ...x, isRead: true })));
                void markAllRead().catch(() => undefined);
              },
            }
          : undefined
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={!!rows && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({ list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 } });
