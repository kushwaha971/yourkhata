import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { uuid4 } from '../../../utils/uuid';
import { getSettings, listRoutes, messageText, recordMessage, remindList, saveRoute, saveSettings } from '../api/lendingService';
import { useLendingNav } from '../navigation';
import type { LendingSettings, Loan, RemindKind, Route } from '../types/lending.types';
import { rupees, whatsappHref } from '../view-model/lendingDisplay';

const useRole = () => useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId));

/** Dev's /lending/routes: the lines collected on; Add a route. */
export function RoutesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useLendingNav();
  const canWrite = useRole()?.role !== 'accountant';
  const [rows, setRows] = useState<Route[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  const load = useCallback(() => {
    listRoutes().then((r) => { setRows(r); setFailed(false); }, () => setFailed(true));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (rows) markReady('lending-routes');
  }, [rows]);
  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await saveRoute(name.trim(), undefined, key.current);
      key.current = uuid4();
      dispatch(snackbarShown({ message: t('lending.routes.saved', { name: name.trim() }) }));
      setName('');
      load();
    } catch (thrown) {
      setError(toApiError(thrown).message || t('lending.routes.error'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <UbScreen testID="screen-lending-routes" kind="pushed" title={t('lending.routes.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'routes-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbText variant="body" tone="ink2">{t('lending.routes.subtitle')}</UbText>
        {canWrite ? (
          <View style={styles.row}>
            <View style={styles.grow}>
              <UbField testID="route-name" label={t('lending.routes.name')} value={name} maxLength={60} onChangeText={(x) => { setName(x); setError(null); }} error={error ?? undefined}
                returnKeyType="done" onSubmitEditing={() => void add()} />
            </View>
            <UbButton testID="route-add" busy={busy} disabled={!name.trim()} onPress={() => void add()}>{t('lending.routes.add')}</UbButton>
          </View>
        ) : null}
        {!rows && failed ? <UbEmptyState testID="routes-error" icon="wifi" tone="give" alert title={t('lending.routes.error')} description="" action={<UbButton testID="routes-retry" fullWidth onPress={load}>{t('lending.common.tryAgain')}</UbButton>} /> : null}
        {!rows && !failed ? <UbSkeleton count={3} label={t('lending.common.loading')} /> : null}
        {rows && !rows.length ? <UbEmptyState testID="routes-empty" icon="route" title={t('lending.routes.none')} description={t('lending.routes.noneBody')} /> : null}
        {rows?.length ? <View>{rows.map((r, i) => <UbListRow key={r.id} testID="route-row" title={r.name} first={i === 0} last={i === rows.length - 1} />)}</View> : null}
      </ScrollView>
    </UbScreen>
  );
}

/**
 * Dev's /lending/messages: late, due today or due tomorrow, with counts; the
 * message to each borrower in the lender's own words from the server, edited
 * if wanted, sent on WhatsApp one at a time — nothing is sent by the app.
 */
export function LendingMessagesScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useLendingNav();
  const [kind, setKind] = useState<RemindKind>('late');
  const [data, setData] = useState<{ rows: Loan[]; counts: Record<RemindKind, number> } | null>(null);
  const [failed, setFailed] = useState(false);
  const [step, setStep] = useState(0);
  const [text, setText] = useState<{ for: string; text: string; mobile: string } | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const lang = locale.startsWith('hi') ? 'hi' : 'en';
  useEffect(() => {
    const c = new AbortController();
    setStep(0);
    remindList(kind, c.signal).then((d) => { setData(d); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [kind]);
  useEffect(() => {
    if (data) markReady('lending-messages');
  }, [data]);
  const rows = data?.rows ?? [];
  const current = rows[step];
  useEffect(() => {
    if (!current) return undefined;
    const c = new AbortController();
    setDraft(null);
    messageText(current.id, kind, lang, c.signal).then((m) => setText({ for: `${current.id}:${kind}:${lang}`, text: m.text, mobile: m.mobile }), () => undefined);
    return () => c.abort();
  }, [current, kind, lang]);
  const shown = current && text?.for === `${current.id}:${kind}:${lang}` ? text : null;
  const words = draft ?? shown?.text ?? '';
  const send = () => {
    if (!current || !shown) return;
    if (!shown.mobile) dispatch(snackbarShown({ message: t('lending.remind.noMobile', { name: current.borrower }) }));
    else {
      void Linking.openURL(whatsappHref(shown.mobile, words));
      void recordMessage(current.id, kind, words, uuid4()).catch(() => undefined);
    }
    setStep((s) => Math.min(s + 1, rows.length));
  };
  const caption = (l: Loan) => (kind === 'late' ? t('lending.messages.lateBy', { count: l.lateDays }) : kind === 'due_today' ? t('lending.messages.dueToday') : t('lending.messages.dueTomorrow'));
  const amount = (l: Loan) => rupees(kind === 'late' ? l.late : kind === 'due_today' ? l.dueToday : l.each);

  return (
    <UbScreen testID="screen-lending-messages" kind="pushed" title={t('lending.messages.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'messages-back' }}
      footer={current && shown ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="lending-message-send" variant="get" fullWidth onPress={send}>{t('lending.messages.whatsappStep', { n: step + 1, total: rows.length })}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbText variant="body" tone="ink2">{t('lending.messages.subtitle')}</UbText>
        <UbChips<RemindKind> testID="lending-messages-kind" selected={kind} onSelect={setKind}
          chips={(['late', 'due_today', 'due_tomorrow'] as const).map((k) => ({ value: k, label: data ? t('lending.messages.chipCount', { label: t(`lending.messages.kind.${k}`), count: data.counts[k] }) : t(`lending.messages.kind.${k}`) }))} />
        {!data && failed ? <UbEmptyState testID="lending-messages-error" icon="wifi" tone="give" alert title={t('lending.messages.error')} description="" /> : null}
        {!data && !failed ? <UbSkeleton count={4} label={t('lending.common.loading')} /> : null}
        {data && !rows.length ? <UbEmptyState testID="lending-messages-none" icon="bell" title={t(`lending.messages.none.${kind}`)} description="" /> : null}
        {rows.length ? (
          <>
            <View>
              {rows.map((l, i) => (
                <UbListRow key={l.id} testID="lending-remind-row" title={l.borrower} sub={`${caption(l)} · ${l.number}`} amount={amount(l)}
                  trailing={i < step ? <UbText variant="caption" tone="get">✓</UbText> : undefined} first={i === 0} last={i === rows.length - 1} onPress={() => setStep(i)} />
              ))}
            </View>
            {current ? (
              <View style={[styles.card, { backgroundColor: colours.surface }]}>
                <UbText variant="caption" tone="muted">{t('lending.messages.previewFor', { name: current.borrower })}</UbText>
                {!shown ? <UbSkeleton count={1} label={t('lending.common.loading')} /> : (
                  <UbField testID="lending-message-text" label={t('lending.messages.editText')} value={words} multiline onChangeText={setDraft} />
                )}
                <UbText variant="caption" tone="muted">{t('lending.messages.oneAtATime')}</UbText>
              </View>
            ) : <UbText testID="lending-messages-done" variant="body" tone="get">{t('lending.messages.allDone')}</UbText>}
          </>
        ) : null}
      </ScrollView>
    </UbScreen>
  );
}

/** Dev's /lending/settings (owner only): the name on messages and the UPI ID. */
export function LendingSettingsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useLendingNav();
  const tenant = useRole();
  const owner = tenant?.role === 'owner' || tenant?.role === 'admin';
  const [s, setS] = useState<LendingSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [signAs, setSignAs] = useState('');
  const [upi, setUpi] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!owner) return undefined;
    const c = new AbortController();
    getSettings(c.signal).then((r) => { setS(r); setSignAs(r.signAs); setUpi(r.upiId); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [owner]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await saveSettings({ signAs: signAs.trim(), upiId: upi.trim() });
      dispatch(snackbarShown({ message: t('lending.settings.saved') }));
    } catch (thrown) {
      const e = toApiError(thrown);
      const d = (e.details ?? {}) as Record<string, string[]>;
      setError(d.upi_id?.[0] ?? d.sign_as?.[0] ?? (e.message || t('lending.settings.saveError')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <UbScreen testID="screen-lending-settings" kind="pushed" title={t('lending.settings.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'lending-settings-back' }}
      footer={owner && s ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="lending-settings-save" fullWidth busy={busy} onPress={() => void save()}>{t('lending.common.save')}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {!owner ? <UbEmptyState testID="lending-settings-owner-only" icon="shield" title={t('lending.common.ownerOnly.title')} description={t('lending.common.ownerOnly.body')} /> : null}
        {owner && !s && failed ? <UbEmptyState testID="lending-settings-error" icon="wifi" tone="give" alert title={t('lending.settings.error')} description="" /> : null}
        {owner && !s && !failed ? <UbSkeleton count={2} label={t('lending.common.loading')} /> : null}
        {s ? (
          <>
            <UbField testID="lending-sign-as" label={t('lending.settings.name')} hint={t('lending.settings.nameHint', { name: s.name })} value={signAs} maxLength={60} onChangeText={setSignAs} />
            <UbField testID="lending-upi" label={t('lending.settings.upi')} value={upi} autoCapitalize="none" maxLength={60} onChangeText={setUpi} error={error ?? undefined} />
          </>
        ) : null}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
