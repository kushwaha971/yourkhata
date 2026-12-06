import { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbField,
  UbListRow,
  UbOtpInput,
  UbScreen,
  UbSkeleton,
  UbStatusBanner,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import {
  cancelDeletion,
  getDeletion,
  listExports,
  requestDeleteCode,
  requestDeletion,
  requestExport,
  type DataExport,
  type Deletion,
} from '../api/dataService';

const size = (b: number | null) =>
  b == null
    ? ''
    : b > 1_048_576
    ? `${(b / 1_048_576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

/**
 * Your data, dev's `/settings/data`: download all the business's data (a
 * ZIP that is ready in a few minutes, each download with its state and its
 * link's expiry), and — for the owner — delete the business: the
 * consequences in dev's words, a code to the owner's own mobile, the
 * business's name typed to confirm; while it is pending, the countdown and
 * Keep the business.
 */
export function DataScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const owner = useAppSelector(
    st =>
      st.auth.session?.tenants.find(
        x => x.id === st.auth.session?.activeTenantId,
      )?.role === 'owner',
  );
  const [exports, setExports] = useState<DataExport[] | null>(null);
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<'delete' | 'cancel' | null>(null);
  const [challenge, setChallenge] = useState<{
    challengeId: string;
    codeLength: number;
  } | null>(null);
  const [code, setCode] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const today = todayIst();

  const load = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    Promise.all([
      listExports(signal).then(setExports, () => setExports([])),
      getDeletion(signal).then(setDeletion, () => undefined),
    ]).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (exports) markReady('data');
  }, [exports]);

  const fail = (thrown: unknown, key: string) => {
    const e = toApiError(thrown);
    dispatch(
      snackbarShown({
        message:
          e.status === 0 ? t('common.network.offline') : e.message || t(key),
      }),
    );
  };
  const startExport = async () => {
    setBusy(true);
    try {
      await requestExport();
      dispatch(snackbarShown({ message: t('data.export.started') }));
      load();
    } catch (thrown) {
      fail(thrown, 'data.export.error');
    } finally {
      setBusy(false);
    }
  };
  const sendCode = async () => {
    setBusy(true);
    try {
      setChallenge(await requestDeleteCode());
      setError(null);
    } catch (thrown) {
      setError(toApiError(thrown).message || t('data.delete.code.sendError'));
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (!challenge || !deletion) return;
    if (code.length < challenge.codeLength)
      return setError(t('data.delete.code.required'));
    if (!confirmName.trim()) return setError(t('data.delete.confirm.required'));
    if (confirmName.trim() !== deletion.businessName)
      return setError(t('data.delete.confirm.mismatch'));
    setBusy(true);
    try {
      setDeletion(
        await requestDeletion({
          challengeId: challenge.challengeId,
          code,
          confirmName: confirmName.trim(),
          reason: reason.trim(),
        }),
      );
      setSheet(null);
      dispatch(snackbarShown({ message: t('data.delete.requested') }));
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.message || t('data.delete.error'));
    } finally {
      setBusy(false);
    }
  };

  const pending =
    deletion?.status === 'pending_deletion' || !!deletion?.scheduledFor;
  const daysLeft = deletion?.scheduledFor
    ? Math.max(
        0,
        Math.ceil(
          (Date.parse(deletion.scheduledFor) - Date.parse(today)) / 86_400_000,
        ),
      )
    : 0;

  return (
    <UbScreen
      testID="screen-data"
      kind="pushed"
      title={t('data.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'data-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={!!exports && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbText variant="body" tone="ink2">
          {t('data.subtitle')}
        </UbText>
        {pending && deletion ? (
          <UbStatusBanner
            testID="data-pending"
            tone="give"
            title={t('data.delete.pending.title', {
              date: shortDate(
                (deletion.scheduledFor ?? today).slice(0, 10),
                '',
              ),
            })}
            description={t('data.delete.pending.countdown', { days: daysLeft })}
          />
        ) : null}
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">{t('data.export.title')}</UbText>
          <UbText variant="body" tone="ink2">
            {t('data.export.body')}
          </UbText>
          <UbButton
            testID="data-export"
            fullWidth
            busy={busy && !sheet}
            onPress={() => void startExport()}
          >
            {t('data.export.start')}
          </UbButton>
          {!exports ? (
            <UbSkeleton count={2} label={t('app.common.loading')} />
          ) : exports.length === 0 ? (
            <UbText variant="caption" tone="muted">
              {t('data.export.empty')}
            </UbText>
          ) : (
            <View>
              {exports.map((x, i) => (
                <UbListRow
                  key={x.id}
                  testID="data-export-row"
                  title={t('data.export.row.started', {
                    when: shortDate(x.requestedAt.slice(0, 10), today),
                  })}
                  sub={
                    x.status === 'succeeded'
                      ? t('data.export.row.ready', {
                          rows: x.rows,
                          size: size(x.sizeBytes),
                          expires: x.expiresAt
                            ? shortDate(x.expiresAt.slice(0, 10), '')
                            : '',
                        })
                      : undefined
                  }
                  trailing={
                    <UbBadge
                      label={t(`data.export.status.${x.status}`)}
                      tone={
                        x.status === 'succeeded'
                          ? 'get'
                          : x.status === 'failed' || x.status === 'expired'
                          ? 'give'
                          : 'muted'
                      }
                    />
                  }
                  chevron={!!x.downloadUrl && x.status === 'succeeded'}
                  onPress={
                    x.downloadUrl && x.status === 'succeeded'
                      ? () => void Linking.openURL(x.downloadUrl!)
                      : undefined
                  }
                  accessibilityLabel={
                    x.downloadUrl ? t('data.export.download') : undefined
                  }
                  first={i === 0}
                  last={i === exports.length - 1}
                />
              ))}
            </View>
          )}
        </View>
        {owner && deletion ? (
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            <UbText variant="sectionHead">{t('data.delete.title')}</UbText>
            {pending ? (
              <UbButton
                testID="data-cancel-deletion"
                fullWidth
                onPress={() => setSheet('cancel')}
              >
                {t('data.cancel.action')}
              </UbButton>
            ) : (
              <>
                <UbText variant="body" tone="ink2">
                  {t('data.delete.body', { days: deletion.coolOffDays })}
                </UbText>
                {!deletion.exportFresh ? (
                  <UbText variant="caption" tone="warn">
                    {t('data.delete.exportFirst')}
                  </UbText>
                ) : null}
                <UbButton
                  testID="data-delete"
                  variant="outlineGive"
                  fullWidth
                  onPress={() => {
                    setChallenge(null);
                    setCode('');
                    setConfirmName('');
                    setReason('');
                    setError(null);
                    setSheet('delete');
                  }}
                >
                  {t('data.delete.action')}
                </UbButton>
              </>
            )}
          </View>
        ) : null}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={
          sheet === 'cancel'
            ? t('data.cancel.title')
            : t('data.delete.dialog.title')
        }
        closeLabel={t('data.cancel.keep')}
      >
        {sheet === 'delete' && deletion ? (
          <View style={styles.sheet}>
            {(['readOnly', 'removed', 'gst', 'coolOff'] as const).map(k => (
              <UbText key={k} variant="body" tone="ink2">
                {`• ${t(`data.delete.consequence.${k}`, {
                  days: deletion.coolOffDays,
                })}`}
              </UbText>
            ))}
            {challenge ? (
              <>
                <UbText variant="rowTitle">{t('data.delete.code.sent')}</UbText>
                <UbOtpInput
                  testID="data-delete-code"
                  length={challenge.codeLength}
                  value={code}
                  onChange={setCode}
                  onComplete={() => undefined}
                  label={t('data.delete.code.sent')}
                  invalid={!!error}
                  disabled={busy}
                />
                <UbField
                  testID="data-delete-name"
                  label={t('data.delete.confirm.label', {
                    name: deletion.businessName,
                  })}
                  value={confirmName}
                  onChangeText={setConfirmName}
                />
                <UbField
                  testID="data-delete-reason"
                  label={t('data.delete.reason.label')}
                  placeholder={t('data.delete.reason.placeholder')}
                  value={reason}
                  onChangeText={setReason}
                  maxLength={300}
                />
                {error ? (
                  <UbText variant="caption" tone="give">
                    {error}
                  </UbText>
                ) : null}
                <UbButton
                  testID="data-delete-submit"
                  variant="give"
                  fullWidth
                  busy={busy}
                  onPress={() => void submit()}
                >
                  {busy
                    ? t('data.delete.dialog.submitting')
                    : t('data.delete.dialog.submit')}
                </UbButton>
              </>
            ) : (
              <>
                <UbText variant="caption" tone="muted">
                  {t('data.delete.code.why')}
                </UbText>
                {error ? (
                  <UbText variant="caption" tone="give">
                    {error}
                  </UbText>
                ) : null}
                <UbButton
                  testID="data-delete-send-code"
                  fullWidth
                  busy={busy}
                  onPress={() => void sendCode()}
                >
                  {t('data.delete.code.send')}
                </UbButton>
              </>
            )}
          </View>
        ) : null}
        {sheet === 'cancel' ? (
          <View style={styles.sheet}>
            <UbText variant="body" tone="ink2">
              {t('data.cancel.body')}
            </UbText>
            <UbButton
              testID="data-cancel-confirm"
              fullWidth
              busy={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  setDeletion(await cancelDeletion());
                  setSheet(null);
                  dispatch(snackbarShown({ message: t('data.cancel.done') }));
                } catch (thrown) {
                  fail(thrown, 'data.cancel.error');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('data.cancel.confirm')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
  sheet: { padding: 16, gap: 10 },
});
