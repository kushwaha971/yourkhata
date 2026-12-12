import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { ContactPickButton } from '../../../components/ContactPickButton';
import { useGreeting } from '../../businesses/components/useGreeting';

import { UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbFab, UbField, UbListRow, UbPillTabs, UbScreen, UbSearchInput, UbSheetOption, UbSkeleton, UbText, UbToggleRow } from '../../../design-system';
import type { TextInputRef } from '../../../design-system/UbField';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { uuid4 } from '../../../utils/uuid';
import { collectFee, enrolStudent, getSeats, getStudent, listPayments, listStudents, messageText, previewFee, recordMessage, removePayment, setStudentStatus } from '../api/libraryService';
import { LibraryTabs } from '../components/LibraryTabs';
import { useLibraryNav } from '../navigation';
import type { FeeFilter, Payment, SeatMap, Student, StudentDetail, StudentsPage } from '../types/library.types';
import { FEE_TONE, FEE_WORD, rupees, seatLine, shortDate } from '../view-model/libraryDisplay';
import { StudentListRow } from './LibraryHomeScreen';

const MONEY = /^\d{0,9}(\.\d{0,2})?$/;
const plain = (v: string) => (v.endsWith('.00') ? v.slice(0, -3) : v);
const dayMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const useAccess = () => {
  const role = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  return { canWrite: role !== 'accountant', canManage: role === 'owner' || role === 'admin' };
};
type Show = FeeFilter | 'left';

/** Dev's /library/students: everyone enrolled by fee status (or left), searched; Enrol student. */
export function StudentsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useLibraryNav();
  const today = todayIst();
  const { canWrite } = useAccess();
  const [show, setShow] = useState<Show>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState<StudentsPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [enrolling, setEnrolling] = useState(false);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    const query = show === 'left' ? { q: q.trim(), status: 'left' as const, pageSize: 100 } : { q: q.trim(), fee: show, pageSize: 100 };
    const timer = setTimeout(() => listStudents(query, c.signal).then((p) => { setPage(p); setFailed(false); }, () => !c.signal.aborted && setFailed(true)), q ? 250 : 0);
    return () => { clearTimeout(timer); c.abort(); };
  }, [show, q, nonce]);
  useEffect(() => {
    if (page) markReady('library-students');
  }, [page]);
  const rows = page?.rows ?? [];
  const chips = (['all', 'over', 'soon', 'part', 'paid', 'hold'] as const).map((k) => ({ value: k as Show, label: page ? t('library.students.chipCount', { label: t(`library.students.chip.${k}`), count: page.counts[k] }) : t(`library.students.chip.${k}`) }));
  const body = (() => {
    if (!page && failed) return <UbEmptyState testID="students-error" icon="wifi" tone="give" alert title={t('library.students.error')} description="" action={<UbButton testID="students-retry" fullWidth onPress={reload}>{t('library.common.tryAgain')}</UbButton>} />;
    if (!page) return <UbSkeleton count={5} label={t('library.common.loading')} />;
    if (!rows.length) return q.trim() || show !== 'all' ? <UbEmptyState testID="students-no-match" icon="search" title={t('library.students.noMatch.title')} description={q.trim() ? t('library.students.noMatch.body', { q: q.trim() }) : ''} /> : <UbEmptyState testID="students-empty" icon="users" title={t('library.students.empty.title')} description={t('library.students.empty.body')} />;
    return <View>{rows.map((s, i) => <StudentListRow key={s.id} s={s} today={today} first={i === 0} last={i === rows.length - 1} onPress={() => nav.push({ name: 'student', id: s.id })} />)}</View>;
  })();
  const { greeting, sheet } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'profile' }), onBell: () => nav.push({ name: 'notifications' }) });
  return (
    <UbScreen testID="screen-library-students" title={t('library.students.title')} footer={<>{sheet}<LibraryTabs /></>}
      account={{ ...greeting, icons: (canWrite ? { end: [{ icon: 'upload' as const, label: t('library.students.import'), onPress: () => nav.push({ name: 'import' }), testID: 'students-import' }] } : undefined)?.end ?? [] }}
      overlay={canWrite ? <UbFab testID="library-enrol" label={t('library.home.enrol')} aboveTabs onPress={() => setEnrolling(true)} /> : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbSearchInput testID="students-search" value={q} onChange={setQ} placeholder={t('library.students.search')} clearLabel={t('library.common.close')} />
        <UbChips<Show> testID="students-show" selected={show} onSelect={setShow} chips={[...chips, { value: 'left', label: t('library.students.chip.left') }]} />
        {body}
      </ScrollView>
      {enrolling ? <EnrolSheet onClose={() => setEnrolling(false)} onSaved={(id) => { setEnrolling(false); reload(); nav.push({ name: 'student', id }); }} /> : null}
    </UbScreen>
  );
}

/** Dev's EnrolDrawer: name, mobile, shift, a free seat, the monthly fee and what is paid now. */
export function EnrolSheet({ onClose, onSaved }: Readonly<{ onClose: () => void; onSaved: (id: string) => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const today = todayIst();
  const [map, setMap] = useState<SeatMap | null>(null);
  const [shiftId, setShiftId] = useState('');
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [seat, setSeat] = useState('');
  const [fee, setFee] = useState('');
  const [paid, setPaid] = useState('');
  const [mode, setMode] = useState<'cash' | 'upi'>('cash');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  const mobileRef = useRef<TextInputRef>(null);
  useEffect(() => {
    const c = new AbortController();
    getSeats(shiftId, c.signal).then((m) => {
      setMap(m);
      if (!shiftId && m.shifts[0]) {
        setShiftId(m.shiftId ?? m.shifts[0].id);
        setFee(plain((m.shifts.find((x) => x.id === m.shiftId) ?? m.shifts[0]).monthlyFee));
      }
    }, () => undefined);
    return () => c.abort();
  }, [shiftId]);
  const free = useMemo(() => (map?.seats ?? []).filter((s) => !s.student).map((s) => s.number), [map]);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const s = await enrolStudent({ name: name.trim(), mobile, shiftId, seat, monthlyFee: fee, joinedOn: today, firstPayment: paid, mode }, key.current);
      key.current = uuid4();
      dispatch(snackbarShown({ message: t('library.enrol.saved', { name: s.name }) }));
      onSaved(s.id);
    } catch (thrown) {
      const e = toApiError(thrown);
      const d = (e.details ?? {}) as Record<string, string[]>;
      setError(Object.values(d)[0]?.[0] ?? (e.message || t('library.enrol.error')));
    } finally {
      setBusy(false);
    }
  };
  return (
    <UbActionSheet open onClose={onClose} title={t('library.enrol.title')} closeLabel={t('library.common.close')}>
      <View style={styles.pad}>
        <ContactPickButton
          testID="enrol-contacts"
          onPick={(c) => {
            if (c.name) setName(c.name);
            setMobile(c.mobile);
          }}
        />
        <UbField testID="enrol-name" label={t('library.enrol.name')} value={name} maxLength={80} onChangeText={setName} returnKeyType="next" blurOnSubmit={false} onSubmitEditing={() => mobileRef.current?.focus()} />
        <UbField ref={mobileRef} testID="enrol-mobile" label={t('library.enrol.mobile')} hint={t('library.enrol.mobileHint')} prefix="+91" value={mobile} keyboardType="phone-pad" maxLength={10} returnKeyType="done"
          onChangeText={(x) => /^\d{0,10}$/.test(x) && setMobile(x)} />
        {map?.shifts.length ? (
          <>
            <UbText variant="fieldLabel" tone="ink2">{t('library.enrol.shift')}</UbText>
            <UbChips<string> testID="enrol-shift" selected={shiftId} onSelect={(id) => { setShiftId(id); setSeat(''); const sh = map.shifts.find((x) => x.id === id); if (sh) setFee(plain(sh.monthlyFee)); }}
              chips={map.shifts.map((s) => ({ value: s.id, label: s.name }))} />
          </>
        ) : null}
        <UbText variant="fieldLabel" tone="ink2">{t('library.enrol.seat')} · {t('library.enrol.seatHint', { count: free.length })}</UbText>
        <UbChips<string> testID="enrol-seat" selected={seat} onSelect={setSeat} chips={[{ value: '', label: t('library.enrol.noSeat') }, ...free.slice(0, 30).map((n) => ({ value: String(n), label: t('library.enrol.seatNumber', { seat: n }) }))]} />
        <UbField testID="enrol-fee" label={t('library.enrol.fee')} prefix="₹" value={fee} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && setFee(x)} />
        <UbField testID="enrol-paid" label={`${t('library.enrol.firstPayment')} (${t('library.common.optional')})`} hint={t('library.enrol.firstPaymentHint')} prefix="₹" value={paid} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && setPaid(x)} />
        {Number(paid) > 0 ? <UbChips<'cash' | 'upi'> testID="enrol-mode" selected={mode} onSelect={setMode} chips={[{ value: 'cash', label: t('library.mode.cash') }, { value: 'upi', label: t('library.mode.upi') }]} /> : null}
        {error ? <UbText testID="enrol-error" variant="caption" tone="give">{error}</UbText> : null}
        <UbButton testID="enrol-save" fullWidth busy={busy} disabled={!name.trim() || !shiftId || !(Number(fee) > 0)} onPress={() => void save()}>{t('library.enrol.save')}</UbButton>
      </View>
    </UbActionSheet>
  );
}

/** Dev's CollectSheet: one month, three months or part; cash or UPI; the server's "paid to" before saving. */
export function FeeSheet({ student, library, onClose, onSaved }: Readonly<{ student: Student; library: string; onClose: () => void; onSaved: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const today = todayIst();
  const one = Number(student.due) > 0 && student.fee === 'part' ? plain(student.due) : plain(student.monthlyFee);
  const [amount, setAmount] = useState(one);
  const [mode, setMode] = useState<'cash' | 'upi'>('cash');
  const [on, setOn] = useState(today);
  const [share, setShare] = useState(Boolean(student.mobile));
  const [after, setAfter] = useState<{ ask: string; paidTo: string; credit: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  const valid = Number(amount) > 0 && MONEY.test(amount);
  useEffect(() => {
    if (!valid) return undefined;
    const c = new AbortController();
    const timer = setTimeout(() => previewFee(student.id, { amount, mode: 'cash', paidOn: '' }, c.signal).then((p) => setAfter({ ask: amount, paidTo: p.paidTo, credit: p.credit }), () => undefined), 250);
    return () => { clearTimeout(timer); c.abort(); };
  }, [valid, amount, student.id]);
  const shown = valid && after?.ask === amount ? after : null;
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await collectFee(student.id, { amount, mode, paidOn: on }, key.current);
      if (share && student.mobile) {
        void Linking.openURL(`https://wa.me/91${student.mobile.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(r.receipt)}`);
        void recordMessage(student.id, 'receipt', r.receipt, `${key.current}-receipt`).catch(() => undefined);
      }
      key.current = uuid4();
      dispatch(snackbarShown({ message: r.student.fee === 'part' ? t('library.collect.savedPart', { amount: rupees(amount), name: student.name, left: rupees(r.student.due) }) : t('library.collect.saved', { amount: rupees(amount), name: student.name, date: shortDate(r.student.paidTo, today) }) }));
      onSaved();
      onClose();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.status === 0 ? t('common.network.offline') : e.message || t('library.collect.error'));
    } finally {
      setBusy(false);
    }
  };
  void library;
  return (
    <UbActionSheet open onClose={onClose} title={t('library.collect.title')} closeLabel={t('library.common.close')}>
      <View style={styles.pad}>
        <UbText variant="rowTitle">{student.name}</UbText>
        <UbText variant="fieldLabel" tone="ink2">{t('library.collect.howMuch')}</UbText>
        <UbChips<string> testID="fee-choice" selected={amount === plain(student.monthlyFee) ? '1' : amount === plain((Number(student.monthlyFee) * 3).toFixed(2)) ? '3' : 'part'}
          onSelect={(k) => setAmount(k === '1' ? plain(student.monthlyFee) : k === '3' ? plain((Number(student.monthlyFee) * 3).toFixed(2)) : '')}
          chips={[{ value: '1', label: t('library.collect.oneMonth', { amount: rupees(student.monthlyFee) }) }, { value: '3', label: t('library.collect.threeMonths', { amount: rupees((Number(student.monthlyFee) * 3).toFixed(2)) }) }, { value: 'part', label: t('library.collect.part') }]} />
        <UbField testID="fee-amount" label={t('library.collect.amount')} prefix="₹" value={amount} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && setAmount(x)} error={error ?? undefined} />
        {shown ? <UbText testID="fee-after" variant="caption" tone="muted">{Number(shown.credit) > 0 ? t('library.collect.partLeft', { amount: rupees(shown.credit) }) : t('library.collect.after', { date: shortDate(shown.paidTo, today) })}</UbText> : null}
        {student.seat ? <UbText variant="caption" tone="muted">{t('library.collect.seatStays', { seat: student.seat, name: student.name })}</UbText> : null}
        <UbText variant="fieldLabel" tone="ink2">{t('library.collect.mode')}</UbText>
        <UbChips<'cash' | 'upi'> testID="fee-mode" selected={mode} onSelect={setMode} chips={[{ value: 'cash', label: t('library.mode.cash') }, { value: 'upi', label: t('library.mode.upi') }]} />
        <UbText variant="fieldLabel" tone="ink2">{t('library.collect.dateLabel')}</UbText>
        <UbPillTabs<string> testID="fee-date" tabs={[0, -1, -2].map((n) => ({ value: addDays(today, n), label: n ? dayMonth(addDays(today, n)) : t('library.collect.today', { date: dayMonth(today) }) }))} value={on} onChange={setOn} />
        {student.mobile ? <UbToggleRow testID="fee-share" label={t('library.collect.share')} hint={t('library.collect.shareHint')} value={share} onChange={setShare} /> : null}
        <UbButton testID="fee-save" variant="get" fullWidth busy={busy} disabled={!valid} onPress={() => void save()}>{valid ? t('library.collect.save', { amount: rupees(amount) }) : t('library.collect.saveEmpty')}</UbButton>
      </View>
    </UbActionSheet>
  );
}

type Sheet = 'collect' | 'more' | 'remove' | 'hold' | 'leave' | null;

/**
 * One student, dev's /library/students/<id>: seat and shift, the fee status
 * with what is due and when, payments, this month's attendance and messages
 * sent; Collect fee and Remind on WhatsApp; under More, remove the last
 * payment with a reason, put on hold or start again, or mark them left
 * (their seat becomes free; any fee due stays).
 */
export function StudentScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useLibraryNav();
  const today = todayIst();
  const { canWrite, canManage } = useAccess();
  const library = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.name) ?? '';
  const [s, setS] = useState<StudentDetail | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef(uuid4());
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    Promise.all([getStudent(id, c.signal), listPayments(id, false, c.signal)]).then(([d, p]) => { setS(d); setPayments(p); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [id, nonce]);
  useEffect(() => {
    if (s) markReady('library-student');
  }, [s]);
  const say = (message: string) => dispatch(snackbarShown({ message }));
  const remind = async () => {
    if (!s) return;
    try {
      const m = await messageText(s.id, 'fee_due', locale.startsWith('hi') ? 'hi' : 'en');
      void Linking.openURL(`https://wa.me/91${(m.mobile || s.mobile).replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(m.text)}`);
      void recordMessage(s.id, 'fee_due', m.text, uuid4()).catch(() => undefined);
    } catch (thrown) {
      say(toApiError(thrown).message || t('app.common.errorBody'));
    }
  };
  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      key.current = uuid4();
      setSheet(null);
      say(done);
      reload();
    } catch (thrown) {
      setError(toApiError(thrown).message || t('library.student.statusError'));
    } finally {
      setBusy(false);
    }
  };
  if (!s)
    return (
      <UbScreen testID="screen-library-student" kind="pushed" title={t('library.students.title')} back={{ label: t('library.student.back'), onPress: nav.pop, testID: 'student-back' }}>
        <View style={styles.list}>{failed ? <UbEmptyState testID="student-error" icon="wifi" tone="give" alert title={t('library.student.error')} description="" action={<UbButton testID="student-retry" fullWidth onPress={reload}>{t('library.common.tryAgain')}</UbButton>} /> : <UbSkeleton count={5} label={t('library.common.loading')} />}</View>
      </UbScreen>
    );
  const last = payments.find((p) => p.status === 'live');
  const left = s.status === 'left';
  const card = { backgroundColor: colours.surface };
  return (
    <UbScreen testID="screen-library-student" kind="pushed" title={s.name} back={{ label: t('library.student.back'), onPress: nav.pop, testID: 'student-back' }}
      footer={canWrite && !left ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          {s.mobile ? <UbButton testID="student-remind" variant="outline" style={styles.grow} onPress={() => void remind()}>{t('library.seats.remind')}</UbButton> : null}
          <UbButton testID="student-collect" variant="get" style={styles.grow} onPress={() => setSheet('collect')}>{t('library.student.collect')}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{[seatLine(s, t), s.mobile || t('library.student.noMobile'), t('library.student.since', { date: shortDate(s.joinedOn, today) })].join(' · ')}</UbText>
        <View testID="student-fee" style={[styles.card, card]}>
          <View style={styles.row}>
            <UbText variant="rowTitle" style={styles.grow}>{s.fee === 'part' ? t(s.daysLate ? 'library.student.partLate' : 'library.student.partPaid', { paid: rupees((Number(s.monthlyFee) - Number(s.due)).toFixed(2)), fee: rupees(s.monthlyFee), count: s.daysLate }) : left ? t('library.students.left') : t('library.student.dueOn', { date: shortDate(s.paidTo, today) })}</UbText>
            <UbBadge testID="student-fee-badge" tone={FEE_TONE[s.fee]} label={t(FEE_WORD[s.fee])} />
          </View>
          <UbText variant="caption" tone="muted">{t('library.student.paidYear')} · <UbText testID="student-paid-year" variant="caption">{rupees(s.paidThisYear)}</UbText></UbText>
        </View>
        {/* For a student who left too: More is where they join again (the website's Join again). */}
        {canManage ? (
          <View style={styles.row}>
            <UbButton testID="student-more" variant="text" onPress={() => setSheet('more')}>{t('library.common.more')}</UbButton>
          </View>
        ) : null}
        <UbText variant="sectionHead">{t('library.student.payments')}</UbText>
        {!payments.length ? <UbText variant="body" tone="ink2">{t('library.student.noPayments')}</UbText> : (
          <View>
            {payments.map((p, i) => (
              <UbListRow key={p.id} testID="student-payment" title={shortDate(p.paidOn, today)} sub={[t(`library.mode.${p.mode}`), p.fromDate && p.toDate ? `${shortDate(p.fromDate, today)} – ${shortDate(p.toDate, today)}` : t('library.collect.part')].join(' · ')}
                amount={rupees(p.amount)} first={i === 0} last={i === payments.length - 1} />
            ))}
          </View>
        )}
        <UbText variant="sectionHead">{t('library.student.attendance', { month: s.attendanceMonth })}</UbText>
        <UbText variant="body" tone="ink2">{s.attendance.length ? t('library.student.present', { count: s.attendance.length, date: shortDate(s.lastIn?.slice(0, 10), today) }) : t('library.student.neverIn')}</UbText>
        <UbText variant="caption" tone="muted">{t('library.student.messages')} · {t('library.student.messagesCount', { count: s.messages })}</UbText>
      </ScrollView>
      {sheet === 'collect' ? <FeeSheet student={s} library={library} onClose={() => setSheet(null)} onSaved={reload} /> : null}
      <UbActionSheet open={sheet === 'more' || sheet === 'remove' || sheet === 'hold' || sheet === 'leave'} onClose={() => setSheet(null)}
        title={sheet === 'remove' && last ? t('library.payment.removeTitle', { amount: rupees(last.amount) }) : sheet === 'hold' ? t('library.student.holdTitle', { name: s.name }) : sheet === 'leave' ? t('library.student.leaveTitle', { name: s.name }) : t('library.common.moreActions')}
        closeLabel={t('library.common.close')}>
        {sheet === 'more' ? (
          <>
            {last ? <UbSheetOption testID="student-remove-last" label={t('library.payment.removeLatest')} selected={false} onPress={() => { setWhy(''); setError(null); setSheet('remove'); }} /> : null}
            {s.status === 'hold' || left
              ? <UbSheetOption testID="student-resume" label={t(left ? 'library.student.rejoin' : 'library.student.resume')} selected={false} onPress={() => void act(() => setStudentStatus(s.id, 'resume', key.current), t('library.student.resumeDone', { name: s.name }))} />
              : <UbSheetOption testID="student-hold" label={t('library.student.hold')} selected={false} onPress={() => { setError(null); setSheet('hold'); }} />}
            {!left ? <UbSheetOption testID="student-leave" label={t('library.student.leave')} selected={false} onPress={() => { setError(null); setSheet('leave'); }} /> : null}
          </>
        ) : sheet === 'remove' && last ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">{t('library.payment.removeBody')}</UbText>
            <UbField testID="payment-remove-reason" label={t('library.payment.reason')} value={why} maxLength={200} onChangeText={setWhy} error={error ?? undefined} />
            <UbButton testID="payment-remove-confirm" variant="give" fullWidth busy={busy} disabled={!why.trim()} onPress={() => void act(() => removePayment(last.id, why.trim(), key.current), t('library.payment.removed', { amount: rupees(last.amount) }))}>{t('library.payment.remove')}</UbButton>
          </View>
        ) : sheet === 'hold' || sheet === 'leave' ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">{t(sheet === 'hold' ? 'library.student.holdBody' : 'library.student.leaveBody')}</UbText>
            {error ? <UbText variant="caption" tone="give">{error}</UbText> : null}
            <UbButton testID="student-status-confirm" variant={sheet === 'leave' ? 'give' : 'primary'} fullWidth busy={busy}
              onPress={() => void act(() => setStudentStatus(s.id, sheet, key.current), t(sheet === 'hold' ? 'library.student.holdDone' : 'library.student.leaveDone', { name: s.name }))}>
              {t(sheet === 'hold' ? 'library.student.hold' : 'library.student.leave')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 120, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  pad: { padding: 16, gap: 12 },
  foot: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
