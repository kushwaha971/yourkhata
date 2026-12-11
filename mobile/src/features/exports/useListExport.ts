import { useCallback, useEffect, useRef, useState } from 'react';
import { Share } from 'react-native';

import { toApiError } from '../../api/client';
import type { UbRoundIcon } from '../../design-system/UbScreen';
import { usePermissions } from '../../hooks/usePermissions';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppDispatch } from '../../store/hooks';
import { snackbarShown } from '../../store/snackbarSlice';
import { shareFile } from '../../native/media';
import { downloadExport, getExportStatus, requestListExport } from './api/exportService';

/** Dev's EXPORT_POLL_STEPS: every 3 s, every 10 s after half a minute, given up after ten minutes. */
export const pollDelay = (elapsed: number): number => (elapsed >= 30_000 ? 10_000 : 3_000);
export const EXPORT_POLL_GIVE_UP_MS = 10 * 60_000;

/**
 * Dev's `ListExportButton` + `useListExport` (IMP-02), for any list: the
 * list's own path and filters with `?format=csv`. A file goes straight to the
 * share sheet (WhatsApp, Drive, email — a phone's way of saving it); more
 * than 5,000 rows is "Preparing your file…", polled, then shared. Hidden
 * without the list's export permission, as dev hides it; an empty list keeps
 * the icon but says why instead of fetching nothing.
 *
 * The wait lives outside the press: leaving the screen does not lose the file.
 */
export const useListExport = (
  path: string,
  params: Readonly<Record<string, unknown>>,
  { permission, empty = false }: Readonly<{ permission: string | null; empty?: boolean }>,
): UbRoundIcon | undefined => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { can } = usePermissions();
  const [busy, setBusy] = useState(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const latest = useRef({ path, params });
  latest.current = { path, params };

  const say = useCallback((message: string) => dispatch(snackbarShown({ message })), [dispatch]);
  const share = useCallback(async (csv: string, filename: string) => {
    if (await shareFile(csv, filename)) return;
    await Share.share({ title: filename, message: csv });
  }, []);

  const start = useCallback(async () => {
    if (busy) return;
    if (empty) {
      say(t('exports.empty'));
      return;
    }
    setBusy(true);
    try {
      const r = await requestListExport(latest.current.path, latest.current.params);
      if (r.kind === 'file') {
        await share(r.csv, r.filename);
        return;
      }
      say(t('exports.queued', { count: r.rowCount }));
      const began = Date.now();
      while (Date.now() - began < EXPORT_POLL_GIVE_UP_MS) {
        await new Promise((res) => setTimeout(res, pollDelay(Date.now() - began)));
        const status = await getExportStatus(r.exportId).catch(() => 'pending' as const);
        if (status === 'ready') {
          await share(await downloadExport(r.exportId), 'yourkhata-export.csv');
          return;
        }
        if (status === 'failed' || status === 'expired') {
          say(t('exports.failed'));
          return;
        }
      }
    } catch (thrown) {
      const e = toApiError(thrown);
      say(e.status === 0 ? t('common.network.offline') : e.message || t('exports.error'));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [busy, empty, say, share, t]);

  if (!permission || !can(permission)) return undefined;
  return { icon: 'share', label: busy ? t('exports.preparing') : t('exports.action'), onPress: () => void start(), testID: 'list-export' };
};
