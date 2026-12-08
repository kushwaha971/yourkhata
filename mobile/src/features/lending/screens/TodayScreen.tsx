import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbPillTabs, UbScreen, UbSkeleton, UbText, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useGreeting } from '../../businesses/components/useGreeting';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { uuid4 } from '../../../utils/uuid';
import { collect, getToday, notPaid, previewCollect, recordMessage } from '../api/lendingService';
import { LendingTabs } from '../components/LendingTabs';
import { useLendingNav } from '../navigation';
import type { Loan, Round, Stop, StopState } from '../types/lending.types';
import { rupees, STOP_TONE, STOP_WORD, whatsappHref, workLine } from '../view-model/lendingDisplay';

type Show = 'visit' | 'done' | 'not';
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const REASONS = ['closed', 'away', 'noMoney', 'later'] as const;
const MONEY = /^\d{0,9}(\.\d{0,2})?$/;
const plain = (v: string): string => (v.endsWith('.00') ? v.slice(0, -3) : v);
const inShow = (s: StopState, show: Show): boolean => (show === 'visit' ? s === 'late' || s === 'due' : show === 'done' ? s === 'done' : s === 'not');
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * Today, dev's `/lending` home: the day's collection round — collected of
 * due, stops done, money short — filtered by route; the stops to visit, done
 * and not paid. A stop is collected (today's amount, today plus late, or
 * another sum; cash or UPI; with the receipt shared on WhatsApp in dev's
 * words) or marked not paid with the reason and the day they promised.
 */
export function TodayScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useLendingNav();
  const today = todayIst();
  const canWrite = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role) !== 'accountant';
  const lender = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.name) ?? '';
  const [route, setRoute] = useState('');
  const [round, setRound] = useState<Round | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [show, setShow] = useState<Show>('visit');
  const [collecting, setCollecting] = useState<Stop | null>(null);
  const [notPaying, setNotPaying] = useState<Stop | null>(null);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getToday(route, c.signal).then((r) => { setRound(r); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [route, nonce]);
  useEffect(() => {
    if (round) markReady('lending-today');
  }, [round]);

  const date = new Date(`${today}T00:00:00`);
  const dayWords = `${t(`lending.weekday.${WEEKDAYS[date.getDay()]}`)} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
  const stops = (round?.stops ?? []).filter((s) => inShow(s.state, show));
  const percent = round && Number(round.due) > 0 ? Math.min(100, (Number(round.collected) / Number(round.due)) * 100) : 0;

  const body = (() => {
    if (!round && failed) return <UbEmptyState testID="lending-today-error" icon="wifi" tone="give" alert title={t('lending.today.error')} description="" action={<UbButton testID="lending-today-retry" fullWidth onPress={reload}>{t('lending.common.tryAgain')}</UbButton>} />;
    if (!round) return <UbSkeleton count={5} label={t('lending.common.loading')} />;
    if (round.stopsTotal === 0)
      return <UbEmptyState testID="lending-today-empty" icon="loan" title={t('lending.today.empty.title')} description={t('lending.today.empty.body')}
        action={canWrite ? <UbButton testID="lending-today-new-loan" fullWidth onPress={() => nav.push({ name: 'newLoan' })}>{t('lending.today.newLoan')}</UbButton> : undefined} />;
    return (
      <>
        <View testID="lending-round" style={[styles.card, { backgroundColor: colours.surface }]}>
          {round.routes.length ? (
            <UbChips<string> testID="lending-route" selected={route} onSelect={setRoute}
              chips={[{ value: '', label: t('lending.today.allRoutes') }, ...round.routes.map((r) => ({ value: r.id, label: r.name }))]} />
          ) : null}
          <UbText testID="lending-collected" variant="sectionHead">{rupees(round.collected)} <UbText variant="body" tone="ink2">{t('lending.today.collectedOf', { due: rupees(round.due) })}</UbText></UbText>
          <View style={[styles.track, { backgroundColor: colours.fill }]} accessibilityRole="progressbar" accessibilityValue={{ now: Math.round(percent), min: 0, max: 100 }}>
            <View style={[styles.fillBar, { width: `${percent}%`, backgroundColor: BRAND.teal }]} />
          </View>
          <UbText variant="caption" tone="muted">
            {t('lending.today.stopsDone', { done: round.stopsDone, total: round.stopsTotal })}
            {Number(round.short) > 0 ? ` · ${t('lending.today.short', { amount: rupees(round.short) })}` : ''}
          </UbText>
        </View>
        <UbChips<Show> testID="lending-show" selected={show} onSelect={setShow}
          chips={[{ value: 'visit', label: t('lending.today.toVisit', { count: round.toVisit }) }, { value: 'done', label: t('lending.today.done', { count: round.stopsDone }) }, { value: 'not', label: t('lending.today.notPaid', { count: round.notPaid }) }]} />
        {!stops.length ? <UbText variant="caption" tone="muted">{t(`lending.today.none.${show}`)}</UbText> : (
          <View>
            {stops.map((s, i) => (
              <View key={s.id}>
                <UbListRow testID="lending-stop" title={s.borrower}
                  sub={[workLine(s), t('lending.stop.today', { amount: rupees(s.today) }), Number(s.lateAtStart) > 0 ? t('lending.stop.lateAmount', { amount: rupees(s.lateAtStart) }) : null].filter(Boolean).join(' · ')}
                  trailing={s.state === 'done' ? <UbBadge tone="get" label={t('lending.stop.collectedAmount', { amount: rupees(s.collectedToday) })} /> : <UbBadge tone={STOP_TONE[s.state]} label={t(STOP_WORD[s.state])} />}
                  first={i === 0} last={i === stops.length - 1 && (s.state === 'done' || s.state === 'not' || !canWrite)} chevron onPress={() => nav.push({ name: 'loan', id: s.id })} />
                {canWrite && (s.state === 'late' || s.state === 'due') ? (
                  <View style={[styles.actions, { backgroundColor: colours.surface }, i === stops.length - 1 && styles.lastActions]}>
                    <UbButton testID="lending-not-paid" variant="outlineGive" style={styles.grow} onPress={() => setNotPaying(s)}>{t('lending.stop.notPaidButton')}</UbButton>
                    <UbButton testID="lending-collect" variant="get" style={styles.grow} onPress={() => setCollecting(s)}>{t('lending.stop.collect')}</UbButton>
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </>
    );
  })();

  const greetNav = useLendingNav();
  const businessName = useAppSelector((st) => st.auth.session?.tenants.find((x) => x.id === st.auth.session?.activeTenantId)?.name) ?? t('app.hub.title');
  const { greeting, sheet } = useGreeting({ title: businessName, onProfile: () => greetNav.push({ name: 'profile' }), onBell: () => greetNav.push({ name: 'notifications' }) });
  return (
    <UbScreen testID="screen-lending-today" greeting={greeting}
      footer={<LendingTabs />}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('lending.today.subtitle', { day: dayWords, name: round?.name ?? lender })}</UbText>
        {body}
      </ScrollView>
      {sheet}
      {collecting ? <CollectSheet loan={collecting} lender={lender} onClose={() => setCollecting(null)} onSaved={reload} /> : null}
      {notPaying ? <NotPaidSheet loan={notPaying} onClose={() => setNotPaying(null)} onSaved={reload} /> : null}
    </UbScreen>
  );
}

/** Dev's CollectSheet: today, today + late, or another sum; cash or UPI; the receipt on WhatsApp. */
export function CollectSheet({ loan, lender, onClose, onSaved }: Readonly<{ loan: Loan; lender: string; onClose: () => void; onSaved: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const today = todayIst();
  const todayOnly = Number(loan.dueToday) > 0 ? loan.dueToday : loan.each;
  const withLate = (Number(loan.dueToday) + Number(loan.late)).toFixed(2);
  const start = Number(withLate) > 0 ? withLate : todayOnly;
  const [choice, setChoice] = useState<'today' | 'all' | 'other'>(Number(loan.late) > 0 ? 'all' : 'today');
  const [amount, setAmount] = useState(plain(start));
  const [mode, setMode] = useState<'cash' | 'upi'>('cash');
  const [on, setOn] = useState(today);
  const [share, setShare] = useState(Boolean(loan.mobile));
  const [after, setAfter] = useState<{ ask: string; late: string; left: string; daysToGo: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(uuid4());
  const valid = !!amount && Number(amount) > 0 && MONEY.test(amount);
  useEffect(() => {
    if (!valid) return undefined;
    const c = new AbortController();
    const timer = setTimeout(() => previewCollect(loan.id, { amount, mode: 'cash', collectedOn: '' }, c.signal).then((p) => setAfter({ ask: amount, late: p.late, left: p.left, daysToGo: p.daysToGo }), () => undefined), 250);
    return () => { clearTimeout(timer); c.abort(); };
  }, [valid, loan.id, amount]);
  const shown = valid && after?.ask === amount ? after : null;
  const pick = (c: 'today' | 'all' | 'other') => {
    setChoice(c);
    setAmount(c === 'today' ? plain(todayOnly) : c === 'all' ? plain(withLate) : '');
  };
  const save = async () => {
    if (!amount || !MONEY.test(amount)) return;
    setBusy(true);
    setError(null);
    try {
      const r = await collect(loan.id, { amount, mode, collectedOn: on }, key.current);
      if (share && loan.mobile && Number(amount) > 0) {
        void Linking.openURL(whatsappHref(loan.mobile, r.receipt));
        void recordMessage(loan.id, 'receipt', r.receipt, `${key.current}-receipt`).catch(() => undefined);
      }
      key.current = uuid4();
      dispatch(snackbarShown({ message: Number(amount) === 0 ? t('lending.collect.savedNothing', { name: loan.borrower }) : t('lending.collect.saved', { amount: rupees(amount), name: loan.borrower, left: rupees(r.loan.left) }) }));
      onSaved();
      onClose();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.status === 0 ? t('common.network.offline') : e.message || t('lending.collect.error'));
    } finally {
      setBusy(false);
    }
  };
  const label = !amount ? t('lending.collect.saveEmpty') : Number(amount) === 0 ? t('lending.collect.saveNothing') : t('lending.collect.save', { amount: rupees(amount) });
  return (
    <UbActionSheet open onClose={onClose} title={t('lending.collect.title', { name: loan.borrower })} closeLabel={t('lending.common.close')}>
      <View style={styles.pad}>
        <UbText variant="fieldLabel" tone="ink2">{t('lending.collect.howMuch')}</UbText>
        <UbChips<'today' | 'all' | 'other'> testID="collect-choice" selected={choice} onSelect={pick}
          chips={[{ value: 'today', label: t('lending.collect.today', { amount: rupees(todayOnly) }) }, ...(Number(loan.late) > 0 ? [{ value: 'all' as const, label: t('lending.collect.todayLate', { amount: rupees(withLate) }) }] : []), { value: 'other', label: t('lending.collect.other') }]} />
        <UbField testID="collect-amount" label={t('lending.collect.amount')} prefix="₹" value={amount} keyboardType="decimal-pad" onChangeText={(x) => { if (MONEY.test(x)) { setAmount(x); setChoice('other'); } }} error={error ?? undefined} />
        {shown ? (
          <UbText testID="collect-after" variant="caption" tone="muted">
            {[t('lending.collect.afterLead'), Number(shown.late) > 0 ? t('lending.collect.stillLate', { amount: rupees(shown.late) }) : t('lending.collect.nothingLate'), t('lending.collect.left', { amount: rupees(shown.left), number: loan.number }), t('lending.collect.daysToGo', { count: shown.daysToGo })].join(' · ')}
          </UbText>
        ) : null}
        <UbText variant="fieldLabel" tone="ink2">{t('lending.collect.mode')}</UbText>
        <UbChips<'cash' | 'upi'> testID="collect-mode" selected={mode} onSelect={setMode} chips={[{ value: 'cash', label: t('lending.mode.cash') }, { value: 'upi', label: t('lending.mode.upi') }]} />
        <UbText variant="fieldLabel" tone="ink2">{t('lending.collect.dateLabel')}</UbText>
        <UbPillTabs<string> testID="collect-date" tabs={[0, -1, -2].map((n) => ({ value: addDays(today, n), label: n ? dayMonth(addDays(today, n)) : t('lending.collect.onToday', { date: dayMonth(today) }) }))} value={on} onChange={setOn} />
        {loan.mobile ? <UbToggleRow testID="collect-share" label={t('lending.collect.share')} hint={t('lending.collect.shareFrom', { name: lender })} value={share} onChange={setShare} /> : null}
        <UbButton testID="collect-save" variant="get" fullWidth busy={busy} disabled={!amount} onPress={() => void save()}>{label}</UbButton>
      </View>
    </UbActionSheet>
  );
}

/** Dev's NotPaidSheet: why, and the day they promised. */
export function NotPaidSheet({ loan, onClose, onSaved }: Readonly<{ loan: Loan; onClose: () => void; onSaved: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const today = todayIst();
  const [reason, setReason] = useState<string>('closed');
  const [promised, setPromised] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(uuid4());
  const days = useMemo(() => [1, 2, 3, 7].map((n) => addDays(today, n)), [today]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await notPaid(loan.id, { reason: t(`lending.notPaid.reason.${reason}`), promisedOn: promised }, key.current);
      dispatch(snackbarShown({ message: t('lending.notPaid.saved', { name: loan.borrower }) }));
      onSaved();
      onClose();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.status === 0 ? t('common.network.offline') : e.message || t('lending.notPaid.error'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <UbActionSheet open onClose={onClose} title={t('lending.notPaid.title', { name: loan.borrower })} closeLabel={t('lending.common.close')}>
      <View style={styles.pad}>
        <UbText variant="fieldLabel" tone="ink2">{t('lending.notPaid.why')}</UbText>
        <UbChips<string> testID="not-paid-reason" selected={reason} onSelect={setReason} chips={REASONS.map((r) => ({ value: r, label: t(`lending.notPaid.reason.${r}`) }))} />
        <UbText variant="fieldLabel" tone="ink2">{t('lending.notPaid.promised')}</UbText>
        <UbPillTabs<string> testID="not-paid-promised" tabs={days.map((d) => ({ value: d, label: dayMonth(d) }))} value={promised} onChange={(d) => setPromised((p) => (p === d ? '' : d))} />
        {error ? <UbText variant="caption" tone="give">{error}</UbText> : null}
        <UbButton testID="not-paid-save" variant="give" fullWidth busy={busy} onPress={() => void save()}>{t('lending.notPaid.save')}</UbButton>
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fillBar: { height: 8, borderRadius: 4 },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12 },
  lastActions: { borderBottomLeftRadius: 24, borderBottomRightRadius: 24 },
  grow: { flex: 1, minWidth: 0 },
  pad: { padding: 16, gap: 12 },
});
