import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbText } from '../../../design-system';
import { useGreeting } from '../../businesses/components/useGreeting';
import { useAppSelector } from '../../../store/hooks';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';

import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { getHome } from '../api/libraryService';
import { LibraryTabs } from '../components/LibraryTabs';
import { useLibraryNav } from '../navigation';
import type { Home, Student } from '../types/library.types';
import { FEE_TONE, FEE_WORD, feeLine, rupees } from '../view-model/libraryDisplay';

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A student in a list as dev's StudentRow shows one: name, seat and fee line, the fee badge. */
export function StudentListRow({ s, today, first, last, onPress, leading }: Readonly<{ s: Student; today: string; first: boolean; last: boolean; onPress: () => void; leading?: React.ReactNode }>): React.JSX.Element {
  const { t } = useTranslation();
  return <UbListRow testID="library-student-row" leading={leading} title={s.name} sub={feeLine(s, today, t)} trailing={<UbBadge tone={FEE_TONE[s.fee]} label={t(FEE_WORD[s.fee])} />} first={first} last={last} chevron onPress={onPress} />;
}

/**
 * Library Home, dev's /library: seats filled by shift, this month's fees —
 * collected, due this week, overdue — with Remind overdue, and today's
 * students: those whose fee is due or late. Setting up seats or enrolling the
 * first student is said plainly when the library is new.
 */
export function LibraryHomeScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useLibraryNav();
  const today = todayIst();
  const canWrite = usePermissions().can('library.member.write');
  const [home, setHome] = useState<Home | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getHome(c.signal).then((h) => { setHome(h); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [nonce]);
  useEffect(() => {
    if (home) markReady('library-home');
  }, [home]);
  const date = new Date(`${today}T00:00:00`);
  const card = { backgroundColor: colours.surface };

  const body = (() => {
    if (!home && failed) return <UbEmptyState testID="library-home-error" icon="wifi" tone="give" alert title={t('library.home.error')} description="" action={<UbButton testID="library-home-retry" fullWidth onPress={reload}>{t('library.common.tryAgain')}</UbButton>} />;
    if (!home) return <UbSkeleton count={5} label={t('library.common.loading')} />;
    if (home.seats === 0 || home.students === 0)
      return <UbEmptyState testID="library-home-empty" icon="seat" title={t('library.home.empty.title')} description={t(home.seats === 0 ? 'library.home.empty.seats' : 'library.home.empty.students')}
        action={home.seats === 0 ? <UbButton testID="library-home-set-up" fullWidth onPress={() => nav.push({ name: 'settings' })}>{t('library.home.empty.setUp')}</UbButton>
          : <UbButton testID="library-home-enrol" fullWidth onPress={() => nav.setTab('students')}>{t('library.home.enrol')}</UbButton>} />;
    const pct = home.seats ? Math.min(100, (home.seatsFilled / home.seats) * 100) : 0;
    return (
      <>
        <View testID="library-home-seats" style={[styles.card, card]}>
          <View style={styles.head}>
            <UbText testID="library-home-filled" variant="rowTitle" style={styles.grow}>{t('library.home.filled', { filled: home.seatsFilled, seats: home.seats })}</UbText>
            <Pressable accessibilityRole="button" onPress={() => nav.setTab('seats')} hitSlop={10}><UbText variant="body" tone="teal">{t('library.home.seatsLink')}</UbText></Pressable>
          </View>
          <View style={[styles.track, { backgroundColor: colours.fill }]} accessibilityRole="progressbar" accessibilityValue={{ now: Math.round(pct), min: 0, max: 100 }}>
            <View style={[styles.fill, { width: `${pct}%`, backgroundColor: BRAND.teal }]} />
          </View>
          <View style={styles.pills}>
            {home.shifts.map((s) => (
              <UbBadge key={s.id} label={s.fullDay ? t('library.home.shiftFull', { name: s.name, filled: s.filled }) : t('library.home.shift', { name: s.name, filled: s.filled, seats: s.seats })} />
            ))}
          </View>
        </View>
        <View testID="library-home-fees" style={[styles.card, card]}>
          <UbText variant="rowTitle">{t('library.home.fees')}</UbText>
          <View style={styles.figs}>
            <View style={styles.fig}><UbText variant="caption" tone="muted">{t('library.home.collected')}</UbText><UbText testID="library-home-collected" variant="rowTitle">{rupees(home.collected)}</UbText></View>
            <View style={styles.fig}><UbText variant="caption" tone="muted">{t('library.home.dueWeek')}</UbText><UbText testID="library-home-due-week" variant="rowTitle">{rupees(home.dueWeek)}</UbText></View>
            <View style={styles.fig}><UbText variant="caption" tone="muted">{t('library.home.overdue')}</UbText><UbText testID="library-home-overdue" variant="rowTitle" tone="give">{rupees(home.overdue)}</UbText></View>
          </View>
          {home.overdueStudents > 0 ? <UbButton testID="library-home-remind" variant="outlineGive" onPress={() => nav.push({ name: 'messages' })}>{t('library.home.remindOverdue', { count: home.overdueStudents })}</UbButton> : null}
        </View>
        {/* The website's two buttons under the fees card: the desk screen, and Enrol for who may. */}
        <View style={styles.figs}>
          <UbButton testID="library-home-counter" variant="outline" style={styles.grow} onPress={() => nav.push({ name: 'counter' })}>{t('library.home.counter')}</UbButton>
          {canWrite ? <UbButton testID="library-home-enrol-now" style={styles.grow} onPress={() => nav.setTab('students')}>{t('library.home.enrol')}</UbButton> : null}
        </View>
        <UbText variant="sectionHead">{t('library.home.today')}</UbText>
        {!home.today.length ? <UbText variant="body" tone="ink2">{t('library.home.todayNone')}</UbText> : (
          <View>
            {home.today.slice(0, 5).map((s, i, a) => <StudentListRow key={s.id} s={s} today={today} first={i === 0} last={i === a.length - 1} onPress={() => nav.push({ name: 'student', id: s.id })} />)}
          </View>
        )}
      </>
    );
  })();

  const greetNav = useLibraryNav();
  const businessName = useAppSelector((st) => st.auth.session?.tenants.find((x) => x.id === st.auth.session?.activeTenantId)?.name) ?? t('app.hub.title');
  const { greeting, sheet } = useGreeting({ title: businessName, onProfile: () => greetNav.push({ name: 'profile' }), onBell: () => greetNav.push({ name: 'notifications' }) });
  return (
    <UbScreen testID="screen-library-home" greeting={greeting}
      footer={<LibraryTabs />}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        {home ? <UbText variant="body" tone="ink2">{t('library.home.subtitle', { day: t(`library.weekday.${WEEKDAYS[date.getDay()]}`), date: `${date.getDate()} ${MONTHS[date.getMonth()]}`, name: businessName })}</UbText> : null}
        {body}
      </ScrollView>
      {sheet}
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  figs: { flexDirection: 'row', gap: 8 },
  fig: { flex: 1, minWidth: 0, gap: 2 },
});
