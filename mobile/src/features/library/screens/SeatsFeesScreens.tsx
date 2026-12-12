import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useGreeting } from '../../businesses/components/useGreeting';

import { UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbIcon, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, toneBg, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { uuid4 } from '../../../utils/uuid';
import { getFees, getSeats, messageText, moveStudent, recordMessage, setSeatCount } from '../api/libraryService';
import { LibraryTabs } from '../components/LibraryTabs';
import { useLibraryNav } from '../navigation';
import type { FeeFilter, FeesPage, SeatMap, Student } from '../types/library.types';
import { FEE_TONE, FEE_WORD, rupees, shortDate } from '../view-model/libraryDisplay';
import { StudentListRow } from './LibraryHomeScreen';
import { EnrolSheet, FeeSheet } from './StudentsScreen';

const useAccess = () => {
  const role = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role);
  return { canWrite: role !== 'accountant', canManage: role === 'owner' || role === 'admin' };
};
const waUrl = (mobile: string, text: string) => `https://wa.me/91${mobile.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(text)}`;

/**
 * Seats, dev's /library/seats: the seat map for a shift, each seat washed by
 * its student's fee (paid, due soon, overdue, on hold) or empty. A taken seat
 * opens its student's fee with Collect, Move seat and Remind; an empty one
 * offers Enrol here. The owner can change how many seats there are.
 */
export function SeatsScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useLibraryNav();
  const today = todayIst();
  const { canWrite, canManage } = useAccess();
  const [shiftId, setShiftId] = useState('');
  const [map, setMap] = useState<SeatMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [picked, setPicked] = useState<{ number: number; student: Student | null } | null>(null);
  const [sheet, setSheet] = useState<'seat' | 'collect' | 'move' | 'enrol' | 'count' | null>(null);
  const [count, setCount] = useState('');
  const [moveTo, setMoveTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getSeats(shiftId, c.signal).then((m) => { setMap(m); setFailed(false); if (!shiftId && m.shiftId) setShiftId(m.shiftId); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [shiftId, nonce]);
  useEffect(() => {
    if (map) markReady('library-seats');
  }, [map]);
  const say = (message: string) => dispatch(snackbarShown({ message }));
  const remind = async (s: Student) => {
    try {
      const m = await messageText(s.id, 'fee_due', locale.startsWith('hi') ? 'hi' : 'en');
      void Linking.openURL(waUrl(m.mobile || s.mobile, m.text));
      void recordMessage(s.id, 'fee_due', m.text, uuid4()).catch(() => undefined);
    } catch (thrown) {
      say(toApiError(thrown).message || t('app.common.errorBody'));
    }
  };
  const free = (map?.seats ?? []).filter((x) => !x.student).map((x) => x.number);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      key.current = uuid4();
      setSheet(null);
      reload();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(Object.values((e.details ?? {}) as Record<string, string[]>)[0]?.[0] ?? (e.message || t('library.seats.saveError')));
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (!map && failed) return <UbEmptyState testID="seats-error" icon="wifi" tone="give" alert title={t('library.seats.error')} description="" action={<UbButton testID="seats-retry" fullWidth onPress={reload}>{t('library.common.tryAgain')}</UbButton>} />;
    if (!map) return <UbSkeleton count={4} label={t('library.common.loading')} />;
    if (!map.seats.length)
      return <UbEmptyState testID="seats-none" icon="seat" title={t('library.seats.none.title')} description={t('library.seats.none.body')}
        action={canManage ? <UbButton testID="seats-set" fullWidth onPress={() => { setCount(''); setError(null); setSheet('count'); }}>{t('library.seats.edit')}</UbButton> : undefined} />;
    return (
      <>
        <UbChips<string> testID="seats-shift" selected={shiftId} onSelect={setShiftId}
          chips={map.shifts.map((s) => ({ value: s.id, label: s.fullDay ? t('library.seats.chipFull', { name: s.name, filled: s.filled }) : t('library.seats.chip', { name: s.name, filled: s.filled, seats: s.seats }) }))} />
        <UbText testID="seats-count" variant="caption" tone="muted">{t('library.seats.count', { filled: map.filled, seats: map.filled + map.empty, empty: map.empty })}</UbText>
        <View style={styles.grid}>
          {map.seats.map((seat) => {
            const s = seat.student;
            return (
              <Pressable key={seat.number} testID={`seat-${seat.number}`} accessibilityRole="button" accessibilityLabel={s ? `${seat.number} · ${s.name} · ${t(FEE_WORD[s.fee])}` : `${seat.number} · ${t('library.seats.open')}`}
                onPress={() => { setPicked(seat); setError(null); setSheet('seat'); }}
                style={[styles.seat, { backgroundColor: s ? toneBg(colours, FEE_TONE[s.fee]) : colours.surface, borderColor: colours.line }]}>
                <UbText variant="rowTitle">{seat.number}</UbText>
                <UbText variant="caption" tone="ink2" numberOfLines={1}>{s ? s.name.split(' ')[0] : '—'}</UbText>
              </Pressable>
            );
          })}
        </View>
      </>
    );
  })();
  const s = picked?.student ?? null;
  const { greeting, sheet: switchSheet } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'profile' }), onBell: () => nav.push({ name: 'notifications' }) });
  return (
    <UbScreen testID="screen-library-seats" title={t('library.seats.title')} footer={<>{switchSheet}<LibraryTabs /></>}
      account={{ ...greeting, icons: (canManage && map?.seats.length ? { end: [{ icon: 'edit' as const, label: t('library.seats.edit'), onPress: () => { setCount(String(map.seats.length)); setError(null); setSheet('count'); }, testID: 'seats-edit' }] } : undefined)?.end ?? [] }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('library.seats.subtitle')}</UbText>
        {body}
      </ScrollView>
      <UbActionSheet open={sheet === 'seat' || sheet === 'move' || sheet === 'count'} onClose={() => setSheet(null)}
        title={sheet === 'count' ? t('library.seats.edit') : sheet === 'move' ? t('library.move.title') : t('library.seats.seatTitle', { seat: picked?.number ?? '', shift: map?.shifts.find((x) => x.id === shiftId)?.name ?? '' })} closeLabel={t('library.common.close')}>
        {sheet === 'seat' && picked ? (
          <View style={styles.pad}>
            {s ? (
              <>
                <View style={styles.row}>
                  <UbText variant="rowTitle" style={styles.grow}>{s.name}</UbText>
                  <UbBadge tone={FEE_TONE[s.fee]} label={t(FEE_WORD[s.fee])} />
                </View>
                <UbText variant="body" tone="ink2">{[s.mobile || t('library.student.noMobile'), t('library.seats.paidToFee', { date: shortDate(s.paidTo, today), fee: rupees(s.monthlyFee) })].join(' · ')}</UbText>
                <UbButton testID="seat-open-student" variant="outline" fullWidth onPress={() => { setSheet(null); nav.push({ name: 'student', id: s.id }); }}>{s.name}</UbButton>
                {canWrite ? (
                  <View style={styles.row}>
                    {s.mobile ? <UbButton testID="seat-remind" variant="outline" style={styles.grow} onPress={() => void remind(s)}>{t('library.seats.remind')}</UbButton> : null}
                    <UbButton testID="seat-move" variant="outline" style={styles.grow} onPress={() => { setMoveTo(''); setSheet('move'); }}>{t('library.seats.move')}</UbButton>
                    <UbButton testID="seat-collect" variant="get" style={styles.grow} onPress={() => setSheet('collect')}>{t('library.seats.collect', { amount: rupees(Number(s.due) > 0 ? s.due : s.monthlyFee) })}</UbButton>
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <UbText variant="body" tone="ink2">{t('library.seats.emptyBody')}</UbText>
                {canWrite ? <UbButton testID="seat-enrol" fullWidth onPress={() => setSheet('enrol')}>{t('library.seats.enrolHere')}</UbButton> : null}
              </>
            )}
          </View>
        ) : sheet === 'move' && s ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">{t('library.move.now', { place: `${t('library.enrol.seatNumber', { seat: picked?.number ?? '' })} · ${s.shift}` })}</UbText>
            <UbChips<string> testID="move-seat" selected={moveTo} onSelect={setMoveTo} chips={[{ value: 'none', label: t('library.enrol.noSeat') }, ...free.slice(0, 40).map((n) => ({ value: String(n), label: t('library.enrol.seatNumber', { seat: n }) }))]} />
            {error ? <UbText variant="caption" tone="give">{error}</UbText> : null}
            <UbButton testID="move-save" fullWidth busy={busy} disabled={!moveTo} onPress={() => void run(() => moveStudent(s.id, { seat: moveTo === 'none' ? null : Number(moveTo), shiftId: s.shiftId }, key.current))}>{t('library.move.save')}</UbButton>
          </View>
        ) : sheet === 'count' ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">{t('library.seats.editBody')}</UbText>
            <UbField testID="seats-how-many" label={t('library.seats.howMany')} hint={t('library.seats.range')} value={count} keyboardType="number-pad" maxLength={3} onChangeText={(x) => /^\d{0,3}$/.test(x) && setCount(x)} error={error ?? undefined} />
            <UbButton testID="seats-count-save" fullWidth busy={busy} disabled={!(Number(count) > 0)} onPress={() => void run(() => setSeatCount(Number(count)))}>{t('library.common.save')}</UbButton>
          </View>
        ) : null}
      </UbActionSheet>
      {sheet === 'collect' && s ? <FeeSheet student={s} library="" onClose={() => setSheet(null)} onSaved={reload} /> : null}
      {sheet === 'enrol' ? <EnrolSheet onClose={() => setSheet(null)} onSaved={(id) => { setSheet(null); reload(); nav.push({ name: 'student', id }); }} /> : null}
    </UbScreen>
  );
}

/**
 * Fees, dev's /library/fees: this month's collected and still to come; the
 * students by fee — overdue, due soon, part paid, paid, on hold — each
 * opening to Collect; Remind overdue walks the overdue students one at a
 * time on WhatsApp in the library's own words (nothing is sent by the app).
 */
export function FeesScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const colours = useColours();
  const dispatch = useAppDispatch();
  const nav = useLibraryNav();
  const today = todayIst();
  const { canWrite } = useAccess();
  const [fee, setFee] = useState<FeeFilter>('over');
  const [page, setPage] = useState<FeesPage | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [collecting, setCollecting] = useState<Student | null>(null);
  // Picks belong to the chip they were made on: another chip's list starts empty (the website's rule).
  const [pickedFor, setPickedFor] = useState<{ fee: FeeFilter; ids: ReadonlySet<string> }>({ fee: 'over', ids: new Set() });
  const [queue, setQueue] = useState<readonly Student[]>([]);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getFees(fee, c.signal).then((p) => { setPage(p); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [fee, nonce]);
  useEffect(() => {
    if (page) markReady('library-fees');
  }, [page]);
  const rows = page?.rows ?? [];
  const picked: ReadonlySet<string> = pickedFor.fee === fee ? pickedFor.ids : new Set();
  const pickedRows = rows.filter((r) => picked.has(r.id));
  // Summed in paise, so ₹0.10 + ₹0.20 is never ₹0.30000000000000004.
  const pickedDue = pickedRows.reduce((sum, r) => sum + Math.round(Number(r.due || 0) * 100), 0) / 100;
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPickedFor({ fee, ids: next });
  };

  /** The website's useRemind: WhatsApp opens with the library's own words and the person at the desk presses send; nothing is sent by the app. */
  const remind = async (s: Student) => {
    if (!s.mobile) {
      dispatch(snackbarShown({ message: t('library.remind.noMobile', { name: s.name }) }));
      return;
    }
    setBusy(true);
    try {
      const m = await messageText(s.id, 'fee_due', locale.startsWith('hi') ? 'hi' : 'en');
      await Linking.openURL(waUrl(m.mobile || s.mobile, m.text));
      void recordMessage(s.id, 'fee_due', m.text, uuid4()).catch(() => undefined);
    } catch {
      dispatch(snackbarShown({ message: t('library.remind.error') }));
    } finally {
      setBusy(false);
    }
  };
  /** One at a time: WhatsApp opens for the first; the bar offers the next. */
  const startQueue = (list: readonly Student[]) => {
    const [first, ...rest] = list;
    if (!first) return;
    setQueue(rest);
    void remind(first);
  };
  const overdue = rows.filter((r) => r.fee === 'over');

  const tick = (s: Student) => {
    const on = picked.has(s.id);
    return (
      <Pressable testID="fees-pick" accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={t('library.fees.pick', { name: s.name })}
        hitSlop={10} onPress={() => toggle(s.id)} style={[styles.tick, { borderColor: on ? BRAND.teal : colours.line, backgroundColor: on ? BRAND.teal : colours.surface }]}>
        {on ? <UbIcon name="check" size={16} color="#fff" /> : null}
      </Pressable>
    );
  };

  const body = (() => {
    if (!page && failed) return <UbEmptyState testID="fees-error" icon="wifi" tone="give" alert title={t('library.fees.error')} description="" action={<UbButton testID="fees-retry" fullWidth onPress={reload}>{t('library.common.tryAgain')}</UbButton>} />;
    if (!page) return <UbSkeleton count={5} label={t('library.common.loading')} />;
    if (!rows.length) return <UbEmptyState testID="fees-none" icon="cash" title={t(`library.students.chip.${fee}`)} description={fee === 'over' ? t('library.fees.none.overBody') : ''} />;
    return <View>{rows.map((s, i) => <StudentListRow key={s.id} s={s} today={today} first={i === 0} last={i === rows.length - 1} leading={canWrite ? tick(s) : undefined} onPress={() => (canWrite ? setCollecting(s) : nav.push({ name: 'student', id: s.id }))} />)}</View>;
  })();

  const dock = picked.size > 0 || queue.length > 0 ? (
    <View testID="fees-dock" style={[styles.dock, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
      <UbText testID="fees-dock-line" variant="caption" tone="muted">
        {queue.length ? t('library.fees.next', { name: queue[0]?.name ?? '', count: queue.length }) : t('library.fees.selected', { count: picked.size, amount: rupees(pickedDue.toFixed(2)) })}
      </UbText>
      <View style={styles.row}>
        {queue.length ? (
          <>
            <UbButton testID="fees-stop" variant="outline" style={styles.grow} onPress={() => setQueue([])}>{t('library.fees.stop')}</UbButton>
            <UbButton testID="fees-remind-next" style={styles.grow} busy={busy} onPress={() => startQueue(queue)}>{t('library.fees.remindNext')}</UbButton>
          </>
        ) : (
          <>
            <UbButton testID="fees-collect-picked" variant="outline" style={styles.grow} disabled={pickedRows.length !== 1} onPress={() => pickedRows[0] && setCollecting(pickedRows[0])}>{t('library.home.collect')}</UbButton>
            <UbButton testID="fees-remind-picked" style={styles.grow} busy={busy} onPress={() => startQueue(pickedRows)}>{t('library.fees.remindCount', { count: pickedRows.length })}</UbButton>
          </>
        )}
      </View>
    </View>
  ) : null;

  const { greeting, sheet: switchSheet } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'profile' }), onBell: () => nav.push({ name: 'notifications' }) });
  return (
    <UbScreen testID="screen-library-fees" title={t('library.fees.title')} footer={<>{switchSheet}{dock}<LibraryTabs /></>}
      account={{ ...greeting, icons: ({ end: [{ icon: 'scan' as const, label: t('library.fees.poster'), onPress: () => nav.push({ name: 'poster' }), testID: 'fees-poster' }] })?.end ?? [] }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        {page ? (
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            <UbText testID="fees-collected" variant="rowTitle" style={styles.grow}>{t('library.fees.collected', { amount: rupees(page.collected) })}</UbText>
            <UbText testID="fees-to-come" variant="rowTitle" tone="give" style={styles.grow}>{t('library.fees.toCome', { amount: rupees(page.toCome) })}</UbText>
          </View>
        ) : null}
        <UbChips<FeeFilter> testID="fees-show" selected={fee} onSelect={(f) => { setFee(f); setQueue([]); }}
          chips={(['over', 'soon', 'part', 'paid', 'hold', 'all'] as const).map((k) => ({ value: k, label: page ? t('library.students.chipCount', { label: t(`library.students.chip.${k}`), count: page.counts[k] }) : t(`library.students.chip.${k}`) }))} />
        {fee === 'over' && overdue.length && canWrite && !queue.length && !picked.size ? <UbButton testID="fees-remind" variant="outlineGive" busy={busy} onPress={() => startQueue(overdue)}>{t('library.home.remindOverdue', { count: overdue.length })}</UbButton> : null}
        {body}
      </ScrollView>
      {collecting ? <FeeSheet student={collecting} library="" onClose={() => setCollecting(null)} onSaved={() => { setPickedFor({ fee, ids: new Set() }); reload(); }} /> : null}
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  seat: { width: '18%', minWidth: 56, aspectRatio: 1, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center', padding: 4 },
  card: { borderRadius: 24, padding: 16, flexDirection: 'row', gap: 12 },
  col: { flexDirection: 'column', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  pad: { padding: 16, gap: 12 },
  tick: { width: 24, height: 24, borderRadius: 7, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  dock: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12, gap: 8, borderTopWidth: 1 },
});
