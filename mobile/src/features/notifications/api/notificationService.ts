import { api } from '../../../api/client';

/** `/notifications` (Part 22 §22.12): the bell's inbox, newest first, and its one unread number. */
export interface NotificationRow {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly body: string;
  /** An in-app path the server checked (`_safe_route`), opened on a tap. */
  readonly route: string;
  readonly isRead: boolean;
  readonly createdAt: string;
}
type Wire = Readonly<Record<string, unknown>>;

export const unreadCount = async (signal?: AbortSignal): Promise<number> => Number(((await api.get('/notifications/unread-count', { signal })).data.data as Wire)?.count ?? 0);

export const listNotifications = async (cursor: string | null, signal?: AbortSignal): Promise<{ rows: NotificationRow[]; next: string | null }> => {
  const { data } = await api.get('/notifications', { signal, params: { limit: 30, cursor: cursor ?? undefined } });
  const meta = (data.meta ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map((w) => ({
      id: String(w.id),
      type: String(w.type ?? ''),
      title: String(w.title ?? ''),
      body: String(w.body ?? ''),
      route: String(w.route ?? '/notifications'),
      isRead: w.is_read === true,
      createdAt: String(w.created_at ?? ''),
    })),
    next: meta.next_cursor ? String(meta.next_cursor) : null,
  };
};
export const markRead = async (id: string): Promise<void> => {
  await api.post(`/notifications/${encodeURIComponent(id)}/read`, {});
};
export const markAllRead = async (): Promise<void> => {
  await api.post('/notifications/read-all', {});
};
