import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText } from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { listAttendance, listStudents, markAttendance } from '../api/libraryService';
import { useLibraryNav } from '../navigation';
import type { AttendanceRow, Student } from '../types/library.types';
import { feeLine } from '../view-model/libraryDisplay';
import { FeeSheet } from './StudentsScreen';

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).toLowerCase();

/** Components v2 (item 22): a 36 pt pill in a row's trailing slot, still a button, 44 pt to the thumb. */
function Pill({ label, tone, disabled, onPress, testID }: Readonly<{ label: string; tone: 'get' | 'give' | 'teal'; disabled?: boolean; onPress: () => void; testID: string }>): React.JSX.Element {
  const colours = useColours();
  const bg = tone === 'get' ? colours.getBg : tone === 'give' ? colours.giveBg : colours.fill;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress} hitSlop={4} style={[styles.pill, { backgroundColor: bg }, disabled && styles.dim]}>
      {/* The pill's whole width (stretched, centred), as UbButton: Devanagari sized to itself is drawn narrower than it is. */}
      <UbText variant="badge" tone={tone} align="center">{label}</UbText>
    </Pressable>
  );
}

/**
 * Counter, dev's /library/counter — the screen at the desk. Type a name, a
 * mobile or a seat number and the student is one tap from In, Out or Collect.
 * With nothing typed, who is in the library now, each with Out, so a student
 * walking out is found without typing. The website's words and rules: one key
 * per student, day and direction, so a double tap marks once; a failed load is
 * never "nobody is in".
 */
export function CounterScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useLibraryNav();
  const { can } = usePermissions();
  const canCollect = can('library.fee.create');
  const library = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.name) ?? '';
  const today = useMemo(() => todayIst(), []);
  const [search, setSearch] = useState('');
  const q = search.trim();
  const [results, setResults] = useState<readonly Student[] | null>(null);
  const [inside, setInside] = useState<AttendanceRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [marking, setMarking] = useState<string | null>(null);
  const [collecting, setCollecting] = useState<Student | null>(null);
  const [nonce, setNonce] = useState(0);

  const loadIn = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    listAttendance(today, c.signal).then((r) => { setInside(r); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [today, nonce]);
  useEffect(() => {
    if (!q) {
      setResults(null);
      return undefined;
    }
    const c = new AbortController();
    const timer = setTimeout(() => listStudents({ q, page: 1, pageSize: 10 }, c.signal).then((p) => setResults(p.rows), () => undefined), 200);
    return () => { clearTimeout(timer); c.abort(); };
  }, [q, nonce]);

  const byStudent = useMemo(() => new Map((inside ?? []).map((a) => [a.studentId, a])), [inside]);
  const insideNow = (inside ?? []).filter((a) => !a.outAt);

  const mark = async (s: { id: string; name: string }, out: boolean) => {
    setMarking(s.id);
    try {
      await markAttendance(s.id, out, `${s.id}-${today}-${out ? 'out' : 'in'}`);
      dispatch(snackbarShown({ message: t(out ? 'library.counter.outDone' : 'library.counter.inDone', { name: s.name }) }));
      loadIn();
    } catch {
      dispatch(snackbarShown({ message: t('library.counter.markError') }));
    } finally {
      setMarking(null);
    }
  };

  const actions = (s: Student) => {
    if (!canCollect || s.status === 'left') return undefined;
    const row = byStudent.get(s.id);
    const isIn = Boolean(row && !row.outAt);
    return (
      <View style={styles.actions}>
        <Pill testID="library-counter-mark" tone={isIn ? 'give' : 'get'} disabled={marking === s.id || Boolean(row?.outAt)} label={row?.outAt ? t('library.counter.wentOut') : isIn ? t('library.counter.out') : t('library.counter.in')} onPress={() => void mark(s, isIn)} />
        {s.fee !== 'paid' && s.fee !== 'hold' ? (
          <Pill testID="library-counter-collect" tone="teal" label={t('library.home.collect')} onPress={() => setCollecting(s)} />
        ) : null}
      </View>
    );
  };

  const body = (() => {
    if (q) {
      if (!results) return <UbSkeleton count={3} label={t('library.common.loading')} />;
      if (!results.length) return <UbEmptyState testID="library-counter-no-match" icon="search" tone="muted" title={t('library.students.noMatch.title')} description={t('library.students.noMatch.body', { q })} />;
      return (
        <View testID="library-counter-results">
          {results.map((s, i) => (
            <UbListRow key={s.id} testID="library-counter-row" title={s.name} sub={feeLine(s, today, t)} avatar={s.name}
              trailing={actions(s)} first={i === 0} last={i === results.length - 1} onPress={() => nav.push({ name: 'student', id: s.id })} />
          ))}
        </View>
      );
    }
    return (
      <>
        <UbText testID="library-counter-in-now" variant="sectionHead">{t('library.counter.inNow', { count: insideNow.length })}</UbText>
        {/* A failed load is never "nobody is in": that would be a false fact at the desk. */}
        {!inside && failed ? <UbEmptyState testID="library-counter-error" icon="wifi" tone="give" alert title={t('library.attendance.error')} description="" action={<UbButton fullWidth onPress={loadIn}>{t('library.common.tryAgain')}</UbButton>} /> : null}
        {!inside && !failed ? <UbSkeleton count={3} label={t('library.common.loading')} /> : null}
        {inside && !insideNow.length ? <UbText testID="library-counter-nobody" variant="body" tone="ink2">{t('library.counter.nobodyIn')}</UbText> : null}
        {insideNow.length ? (
          <View testID="library-counter-inside">
            {insideNow.map((a, i) => (
              <UbListRow key={a.id} testID="library-counter-inside-row" title={a.student}
                sub={[a.seat ? t('library.fees.seat', { seat: a.seat }) : null, t('library.counter.since', { time: time(a.inAt) })].filter(Boolean).join(' · ')}
                trailing={canCollect ? <Pill testID="library-counter-out" tone="give" disabled={marking === a.studentId} label={t('library.counter.out')} onPress={() => void mark({ id: a.studentId, name: a.student }, true)} /> : undefined}
                first={i === 0} last={i === insideNow.length - 1} />
            ))}
          </View>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-library-counter" kind="pushed" title={t('library.counter.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'screen-library-counter-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbText variant="body" tone="ink2">{t('library.counter.subtitle')}</UbText>
        <UbSearchInput testID="library-counter-search" value={search} onChange={setSearch} placeholder={t('library.counter.search')} clearLabel={t('library.common.close')} />
        {body}
      </ScrollView>
      {collecting ? <FeeSheet student={collecting} library={library} onClose={() => setCollecting(null)} onSaved={() => { setCollecting(null); loadIn(); }} /> : null}
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  actions: { flexDirection: 'row', gap: 6, flexShrink: 0 },
  dim: { opacity: 0.55 },
  // Never squeezed by the row: in Hindi "गए" was drawn as "ग" (720 px, 10 Dec).
  pill: { minHeight: 36, minWidth: 56, flexShrink: 0, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center' },
});
