import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbScreen, UbSheetOption, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { uuid4 } from '../../../utils/uuid';
import { closeLoan, getLoan, messageText, recordMessage, removeCollection } from '../api/lendingService';
import { useLendingNav } from '../navigation';
import type { LoanDetail } from '../types/lending.types';
import { planLine, rupees, SCHEDULE_TONE, SCHEDULE_WORD, shortDate, whatsappHref, workLine } from '../view-model/lendingDisplay';
import { CollectSheet, NotPaidSheet } from './TodayScreen';

type Sheet = 'collect' | 'notPaid' | 'more' | 'remove' | 'paid' | 'written_off' | null;

/**
 * One loan, dev's `/lending/loans/<id>`: lent, collected (days of days),
 * late and left with when it ends; the schedule around today or all of it;
 * the collections and the not-paid visits. Collect, Not paid and Remind on
 * WhatsApp in the lender's own words; under More, remove the last
 * collection (it stays in the record as removed), close a loan paid in full
 * or write off what will not be collected — each asks first.
 */
export function LoanScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useLendingNav();
  const today = todayIst();
  const tenant = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId));
  const canCollect = tenant?.role !== 'accountant';
  const canManage = tenant?.role === 'owner' || tenant?.role === 'admin';
  const [loan, setLoan] = useState<LoanDetail | null>(null);
  const [failed, setFailed] = useState(false);
  // A loan that does not exist (a stale link, removed elsewhere) is told apart from a failed load, as on the website.
  const [missing, setMissing] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [all, setAll] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(uuid4());
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getLoan(id, c.signal).then((l) => { setLoan(l); setFailed(false); setMissing(false); }, (e: unknown) => { if (c.signal.aborted) return; setMissing(toApiError(e).status === 404); setFailed(true); });
    return () => c.abort();
  }, [id, nonce]);
  useEffect(() => {
    if (loan) markReady('lending-loan');
  }, [loan]);

  const say = (message: string) => dispatch(snackbarShown({ message }));
  const remind = async () => {
    if (!loan) return;
    try {
      const kind = Number(loan.late) > 0 ? 'late' : 'due_today';
      const m = await messageText(loan.id, kind, locale.startsWith('hi') ? 'hi' : 'en');
      void Linking.openURL(whatsappHref(m.mobile || loan.mobile, m.text));
      void recordMessage(loan.id, kind, m.text, uuid4()).catch(() => undefined);
    } catch (thrown) {
      say(toApiError(thrown).message || t('app.common.errorBody'));
    }
  };
  const live = loan?.collections.filter((c) => c.status === 'live') ?? [];
  const last = live[0];
  const act = async (work: () => Promise<LoanDetail>, done: string, failWord: string) => {
    setBusy(true);
    setError(null);
    try {
      setLoan(await work());
      key.current = uuid4();
      setSheet(null);
      say(done);
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.status === 0 ? t('common.network.offline') : e.message || t(failWord));
    } finally {
      setBusy(false);
    }
  };

  if (!loan)
    return (
      <UbScreen testID="screen-lending-loan" kind="pushed" title={t('lending.loans.title')} back={{ label: t('lending.loan.back'), onPress: nav.pop, testID: 'loan-back' }}>
        <View style={styles.list}>
          {failed && missing ? <UbEmptyState testID="loan-not-found" icon="search" title={t('lending.loan.notFound')} description="" action={<UbButton variant="outline" fullWidth onPress={nav.pop}>{t('lending.loan.back')}</UbButton>} /> : failed ? <UbEmptyState testID="loan-error" icon="wifi" tone="give" alert title={t('lending.loan.error')} description="" action={<UbButton testID="loan-retry" fullWidth onPress={reload}>{t('lending.common.tryAgain')}</UbButton>} /> : <UbSkeleton count={5} label={t('lending.common.loading')} />}
        </View>
      </UbScreen>
    );

  const active = loan.status === 'active';
  const at = loan.schedule.findIndex((r) => r.dueOn >= today);
  const schedule = all ? loan.schedule : loan.schedule.slice(Math.max(0, (at < 0 ? loan.schedule.length : at) - 3), Math.max(0, (at < 0 ? loan.schedule.length : at) - 3) + 7);
  const card = { backgroundColor: colours.surface };
  const fig = (label: string, value: string, sub?: string, testID?: string, tone?: 'give') => (
    <View style={styles.fig}>
      <UbText variant="caption" tone="muted">{label}</UbText>
      <UbText testID={testID} variant="rowTitle" tone={tone}>{value}</UbText>
      {sub ? <UbText variant="caption" tone="muted">{sub}</UbText> : null}
    </View>
  );

  return (
    <UbScreen testID="screen-lending-loan" kind="pushed" title={t('lending.loan.title', { number: loan.number, name: loan.borrower })}
      back={{ label: t('lending.loan.back'), onPress: nav.pop, testID: 'loan-back' }}
      footer={active && canCollect ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="loan-not-paid" variant="outlineGive" style={styles.grow} onPress={() => setSheet('notPaid')}>{t('lending.stop.notPaidButton')}</UbButton>
          <UbButton testID="loan-collect" variant="get" style={styles.grow} onPress={() => setSheet('collect')}>{t('lending.stop.collect')}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{[workLine(loan), planLine(loan, t), t('lending.loan.lentOn', { date: shortDate(loan.startsOn, today) })].join(' · ')}</UbText>
        {!active ? <UbBadge testID="loan-closed" tone={loan.closeReason === 'written_off' ? 'give' : 'get'} label={t(loan.closeReason === 'written_off' ? 'lending.loan.writtenOff' : 'lending.loan.paidUp', { date: shortDate(loan.closedOn, today) })} /> : null}
        <View style={[styles.card, styles.figs, card]}>
          {fig(t('lending.fig.lent'), rupees(loan.lent))}
          {fig(t('lending.fig.collected'), rupees(loan.collected), t('lending.loan.daysOf', { done: loan.paidCount, total: loan.count }), 'loan-collected')}
          {fig(t('lending.fig.late'), rupees(loan.late), loan.lateDays ? t('lending.loan.lateDays', { count: loan.lateDays }) : t('lending.loan.onTime'), 'loan-late', Number(loan.late) > 0 ? 'give' : undefined)}
          {fig(t('lending.fig.left'), rupees(loan.left), loan.endsOn ? t('lending.loan.ends', { date: shortDate(loan.endsOn, today) }) : undefined, 'loan-left')}
        </View>
        <View style={styles.row}>
          {active && loan.mobile ? <UbButton testID="loan-remind" variant="outline" style={styles.grow} onPress={() => void remind()}>{t('lending.loan.remind')}</UbButton> : null}
          <UbButton testID="loan-borrower" variant="outline" style={styles.grow} onPress={() => nav.push({ name: 'borrower', id: loan.borrowerId })}>{t('lending.loan.openBorrower')}</UbButton>
          {canManage && (live.length || active) ? <UbButton testID="loan-more" variant="text" onPress={() => setSheet('more')}>{t('lending.common.more')}</UbButton> : null}
        </View>
        <View style={styles.row}>
          <UbText variant="sectionHead" style={styles.grow}>{t('lending.loan.schedule')}</UbText>
          <UbChips<'near' | 'all'> testID="loan-schedule-show" selected={all ? 'all' : 'near'} onSelect={(v) => setAll(v === 'all')} chips={[{ value: 'near', label: t('lending.loan.aroundToday') }, { value: 'all', label: t('lending.loan.allDays', { count: loan.schedule.length }) }]} />
        </View>
        <View>
          {schedule.map((r, i) => (
            <UbListRow key={r.seq} testID="loan-schedule-row" title={shortDate(r.dueOn, today)} sub={rupees(r.amount)} trailing={<UbBadge tone={SCHEDULE_TONE[r.state]} label={t(SCHEDULE_WORD[r.state])} />} first={i === 0} last={i === schedule.length - 1} />
          ))}
        </View>
        <UbText variant="sectionHead">{t('lending.loan.collections')}</UbText>
        {!loan.collections.length && !loan.visits.length ? <UbText variant="body" tone="ink2">{t('lending.loan.noCollections')}</UbText> : (
          <View>
            {loan.collections.map((c, i) => (
              <UbListRow key={c.id} testID="loan-collection" title={shortDate(c.collectedOn, today)} sub={[t(`lending.mode.${c.mode}`), c.by].filter(Boolean).join(' · ')}
                amount={rupees(c.amount)} trailing={c.status === 'removed' ? <UbBadge label={t('lending.collection.remove')} /> : undefined} first={i === 0} last={i === loan.collections.length - 1 && !loan.visits.length} />
            ))}
            {loan.visits.map((v, i) => (
              <UbListRow key={`${v.day}-${i}`} testID="loan-visit" title={t('lending.loan.notPaidOn', { date: shortDate(v.day, today), reason: v.reason })}
                sub={v.promisedOn ? t('lending.loan.promised', { date: shortDate(v.promisedOn, today) }) : undefined} first={!loan.collections.length && i === 0} last={i === loan.visits.length - 1} />
            ))}
          </View>
        )}
      </ScrollView>
      {sheet === 'collect' ? <CollectSheet loan={loan} lender={tenant?.name ?? ''} onClose={() => setSheet(null)} onSaved={reload} /> : null}
      {sheet === 'notPaid' ? <NotPaidSheet loan={loan} onClose={() => setSheet(null)} onSaved={reload} /> : null}
      <UbActionSheet open={sheet === 'more' || sheet === 'remove' || sheet === 'paid' || sheet === 'written_off'} onClose={() => setSheet(null)}
        title={sheet === 'remove' && last ? t('lending.collection.removeTitle', { amount: rupees(last.amount) }) : sheet === 'paid' ? t('lending.loan.closeTitle', { number: loan.number }) : sheet === 'written_off' ? t('lending.loan.writeOffTitle', { number: loan.number }) : t('lending.common.moreActions')}
        closeLabel={t('lending.common.close')}>
        {sheet === 'more' ? (
          <>
            {last ? <UbSheetOption testID="loan-remove-last" label={t('lending.collection.removeLast')} selected={false} onPress={() => { setWhy(''); setError(null); setSheet('remove'); }} /> : null}
            {active && Number(loan.left) === 0 ? <UbSheetOption testID="loan-close" label={t('lending.loan.close')} selected={false} onPress={() => { setError(null); setSheet('paid'); }} /> : null}
            {active && Number(loan.left) > 0 ? <UbSheetOption testID="loan-write-off" label={t('lending.loan.writeOff')} selected={false} onPress={() => { setError(null); setSheet('written_off'); }} /> : null}
          </>
        ) : sheet === 'remove' && last ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">{t('lending.collection.removeBody')}</UbText>
            <UbField testID="loan-remove-reason" label={t('lending.collection.reason')} value={why} onChangeText={setWhy} maxLength={120} error={error ?? undefined} />
            <UbButton testID="loan-remove-confirm" variant="give" fullWidth busy={busy} disabled={!why.trim()}
              onPress={() => void act(() => removeCollection(last.id, why.trim(), key.current), t('lending.collection.removed', { amount: rupees(last.amount) }), 'lending.collection.removeError')}>
              {t('lending.collection.remove')}
            </UbButton>
          </View>
        ) : sheet === 'paid' || sheet === 'written_off' ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">{sheet === 'paid' ? t('lending.loan.closeBody') : t('lending.loan.writeOffBody', { amount: rupees(loan.left) })}</UbText>
            {error ? <UbText variant="caption" tone="give">{error}</UbText> : null}
            <UbButton testID="loan-close-confirm" variant={sheet === 'paid' ? 'get' : 'give'} fullWidth busy={busy}
              onPress={() => void act(() => closeLoan(loan.id, sheet, key.current), t('lending.loan.closed'), 'lending.loan.closeError')}>
              {sheet === 'paid' ? t('lending.loan.close') : t('lending.loan.writeOff')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16 },
  figs: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  fig: { width: '50%', gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
  pad: { padding: 16, gap: 12 },
  foot: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
