import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND } from '../../../theme';
import { timeOfDay, todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { signOut } from '../../auth/redux/authThunks';
import { useBusinessNavOrNull } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import {
  listDevices,
  logoutEverywhere,
  renameDevice,
  revokeDevice,
  type Device,
} from '../api/devicesService';

type Sheet =
  | { kind: 'menu' | 'rename' | 'logout'; device: Device }
  | { kind: 'all' }
  | null;

/**
 * Devices, dev's `/settings/devices`: every phone and computer signed in to
 * this account, this one marked; Rename and Log out for the others, and Log
 * out everywhere — which signs this phone out too, as dev says it will.
 */
export function DevicesScreen({ onBack }: Readonly<{ onBack?: () => void }> = {}): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNavOrNull();
  const today = todayIst();
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    listDevices(signal)
      .then(d => {
        setDevices(d);
        setFailed(false);
      })
      .catch(() => !signal?.aborted && setFailed(true))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (devices) markReady('devices');
  }, [devices]);

  const title = (d: Device) =>
    d.label ??
    (d.browser && d.os
      ? t('sessions.device.browserOn', { browser: d.browser, os: d.os })
      : d.browser ?? d.os ?? t('sessions.device.unknown'));
  // Dev's deviceCaption: when (date and time, in India), the masked IP, the business.
  const caption = (d: Device) => {
    const at = d.lastUsedAt ?? d.createdAt;
    const when = at ? `${shortDate(todayIst(new Date(at)), today)}, ${timeOfDay(at)}` : null;
    return [when ? t('sessions.lastUsed', { when }) : null, d.ipMasked, d.tenantName].filter(Boolean).join(' · ');
  };
  const run = async (
    work: () => Promise<void>,
    done: string,
    failKey: string,
  ) => {
    setBusy(true);
    try {
      await work();
      setSheet(null);
      dispatch(snackbarShown({ message: t(done) }));
      load();
    } catch (thrown) {
      const e = toApiError(thrown);
      dispatch(
        snackbarShown({
          message:
            e.status === 0
              ? t('common.network.offline')
              : e.message || t(failKey),
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <UbScreen
      testID="screen-devices"
      kind="pushed"
      title={t('sessions.title')}
      back={{
        label: t('app.common.back'),
        onPress: () => (onBack ? onBack() : nav?.pop()),
        testID: 'devices-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!devices && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbText variant="body" tone="ink2">
          {t('sessions.subtitle')}
        </UbText>
        {!devices && failed ? (
          <UbEmptyState
            testID="devices-error"
            icon="wifi"
            tone="give"
            alert
            title={t('sessions.error.title')}
            description={t('sessions.error.body')}
            action={
              <UbButton testID="devices-retry" fullWidth onPress={() => load()}>
                {t('app.common.tryAgain')}
              </UbButton>
            }
          />
        ) : !devices ? (
          <UbSkeleton count={3} label={t('app.common.loading')} />
        ) : (
          <>
            <View>
              {devices.map((d, i) => (
                <UbListRow
                  key={d.id}
                  testID="device-row"
                  title={title(d)}
                  sub={caption(d)}
                  trailing={
                    d.isCurrent ? (
                      <UbBadge label={t('sessions.current')} tone="get" />
                    ) : undefined
                  }
                  first={i === 0}
                  last={i === devices.length - 1}
                  chevron
                  onPress={() => {
                    setName(d.label ?? '');
                    setError(null);
                    setSheet({ kind: 'menu', device: d });
                  }}
                />
              ))}
            </View>
            <UbButton
              testID="devices-logout-all"
              variant="outlineGive"
              fullWidth
              onPress={() => setSheet({ kind: 'all' })}
            >
              {t('sessions.logoutAll')}
            </UbButton>
          </>
        )}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={
          sheet?.kind === 'all'
            ? t('sessions.logoutAll')
            : sheet?.kind === 'rename'
            ? t('sessions.rename.title')
            : sheet?.kind === 'logout'
            ? t('sessions.logout.confirm.title', {
                device: title(sheet.device),
              })
            : sheet
            ? title(sheet.device)
            : ''
        }
        closeLabel={t('moneybook.common.close')}
      >
        {sheet?.kind === 'menu' ? (
          <>
            <UbSheetOption
              testID="device-rename"
              label={t('sessions.rename.action')}
              selected={false}
              onPress={() => setSheet({ kind: 'rename', device: sheet.device })}
            />
            {sheet.device.isCurrent ? (
              <UbText variant="caption" tone="muted" style={styles.pad}>
                {t('sessions.current.hint')}
              </UbText>
            ) : (
              <UbSheetOption
                testID="device-logout"
                label={t('sessions.logout')}
                selected={false}
                onPress={() =>
                  setSheet({ kind: 'logout', device: sheet.device })
                }
              />
            )}
          </>
        ) : null}
        {sheet?.kind === 'rename' ? (
          <View style={styles.pad}>
            <UbField
              testID="device-name"
              label={t('sessions.rename.label')}
              placeholder={t('sessions.rename.placeholder')}
              value={name}
              onChangeText={x => {
                setName(x);
                setError(null);
              }}
              maxLength={60}
              error={error ?? undefined}
            />
            <UbButton
              testID="device-rename-save"
              fullWidth
              busy={busy}
              onPress={() =>
                name.trim()
                  ? void run(
                      () => renameDevice(sheet.device.id, name.trim()),
                      'sessions.rename.saved',
                      'sessions.rename.error',
                    )
                  : setError(t('sessions.rename.required'))
              }
            >
              {busy ? t('sessions.rename.saving') : t('sessions.rename.save')}
            </UbButton>
          </View>
        ) : null}
        {sheet?.kind === 'logout' ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">
              {t('sessions.logout.confirm.body')}
            </UbText>
            <UbButton
              testID="device-logout-confirm"
              variant="give"
              fullWidth
              busy={busy}
              onPress={() =>
                void run(
                  () => revokeDevice(sheet.device.id),
                  'sessions.logout.done',
                  'sessions.logout.error',
                )
              }
            >
              {busy ? t('sessions.logout.working') : t('sessions.logout')}
            </UbButton>
          </View>
        ) : null}
        {sheet?.kind === 'all' ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">
              {t('sessions.logoutAll.confirm')}
            </UbText>
            <UbButton
              testID="devices-logout-all-confirm"
              variant="give"
              fullWidth
              busy={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await logoutEverywhere();
                } catch {
                  // Already dead everywhere: this phone signs out all the same.
                }
                void dispatch(signOut());
              }}
            >
              {t('sessions.logoutAll')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  pad: { padding: 16, gap: 12 },
});
