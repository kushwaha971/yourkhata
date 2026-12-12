import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useGreeting } from '../../businesses/components/useGreeting';

import { UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbStatusBanner, UbText, UbTiles } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { MoneyBookTabs } from '../components/MoneyBookTabs';
import { useRemind } from '../hooks/useRemind';
import { useMoneyBookNav } from '../navigation';
import { selectMoneyBook } from '../redux/moneybookSlice';
import { fetchReminders } from '../redux/moneybookThunks';
import type { ReminderLog } from '../types';
import { dayLabel, promiseBucket, rupees, shortDate } from '../view-model/moneybookDisplay';

type Show = 'late' | 'today' | 'coming' | 'not' | 'done';

/**
 * Reminders, as the canvas draws it (Money Book screen 8): what is due to
 * you and how many were reminded this week, then everyone who owes you —
 * those not yet reminded first — each with a Send that opens WhatsApp.
 */
export function RemindersScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useMoneyBookNav();
  const { reminders, remindersStatus } = useAppSelector(selectMoneyBook);
  const [picked, setPicked] = useState<Show | null>(null);
  const today = useMemo(() => todayIst(), []);
  const load = useCallback(() => dispatch(fetchReminders()), [dispatch]);
  const { remind, busyId } = useRemind(load);

  useEffect(() => {
    const request = load();
    return () => request.abort();
  }, [load]);

  const lastFor = useMemo(() => {
    const map = new Map<string, ReminderLog>();
    for (const log of reminders?.logs ?? []) if (!map.has(log.personId)) map.set(log.personId, log);
    return map;
  }, [reminders]);
  const weekAgo = Date.now() - 7 * 86_400_000;
  const thisWeek = (reminders?.logs ?? []).filter((l) => Date.parse(l.openedAt) >= weekAgo).length;
  const owing = reminders?.owing ?? [];
  const due = owing.reduce((sum, p) => sum + Math.round(Number(p.balance) * 100), 0) / 100;
  // The website's buckets, by the day each person promised (owner, 11 Dec): late first.
  const count = (b: string) => owing.filter((p) => promiseBucket(p, today) === b).length;
  const buckets = (['late', 'today', 'coming'] as const).filter((b) => count(b) > 0);
  // Opens on what needs chasing most: late, else due today, else not yet reminded.
  const show: Show = picked && (picked === 'not' || picked === 'done' || buckets.includes(picked)) ? picked : buckets.find((b) => b !== 'coming') ?? 'not';
  const rows = owing
    .filter((p) => (show === 'not' ? !lastFor.has(p.id) : show === 'done' ? lastFor.has(p.id) : promiseBucket(p, today) === show))
    .sort((a, b) => (show === 'late' || show === 'coming' ? (a.promiseOn ?? '').localeCompare(b.promiseOn ?? '') : 0));

  const body = (() => {
    if (!reminders && remindersStatus === 'failed')
      return <UbEmptyState icon="wifi" tone="give" alert title={t('app.common.error')} description={t('app.common.errorBody')} action={<UbButton fullWidth onPress={() => void load()}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!reminders) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    if (!owing.length) return <UbEmptyState icon="bell" title={t('app.rem.empty.title')} description={t('app.rem.empty.body')} />;
    if (!rows.length) return <UbEmptyState icon="check" tone="get" title={t('app.rem.noneLeft.title')} description={t('app.rem.noneLeft.body')} />;
    return (
      <View>
        {rows.map((p, i) => {
          const last = lastFor.get(p.id);
          return (
            <UbListRow
              key={p.id}
              testID="reminder-row"
              title={p.name}
              // The website's log line: when, which way, and the words that went.
              sub={p.promiseOn && promiseBucket(p, today) ? [t(promiseBucket(p, today) === 'late' ? 'app.promise.late' : 'app.promise.on', { date: shortDate(p.promiseOn, today) }), last ? t('app.rem.when', { when: dayLabel(last.openedAt.slice(0, 10), today, t) }) : null].filter(Boolean).join(' · ') : last ? [t('app.rem.when', { when: dayLabel(last.openedAt.slice(0, 10), today, t) }), t(`moneybook.remind.${last.channel}`), last.text].filter(Boolean).join(' · ') : p.mobile ? t('app.rem.never') : t('app.rem.noMobile')}
              avatar={p.name}
              tone="get"
              amount={rupees(p.balance)}
              first={i === 0}
              last={i === rows.length - 1}
              onPress={() => nav.push({ name: 'person', id: p.id })}
              trailing={
                p.mobile ? (
                  <Pressable testID="reminder-send" accessibilityRole="button" accessibilityLabel={`${t('app.rem.send')} ${p.name}`} disabled={busyId === p.id} onPress={() => void remind(p)} style={[styles.badge, { backgroundColor: colours.getBg }]} hitSlop={8}>
                    <UbText variant="badge" tone="get">
                      {t('app.rem.send')}
                    </UbText>
                  </Pressable>
                ) : null
              }
            />
          );
        })}
      </View>
    );
  })();

  const { greeting, sheet } = useGreeting({ title: t('app.mb.title'), onProfile: () => nav.push({ name: 'profile' }) });
  return (
    <UbScreen
      testID="screen-reminders"
      account={{ ...greeting, icons: [] }}
      title={t('app.tab.reminders')}
      header={
        reminders && owing.length ? (
          <>
            <UbTiles
              tiles={[
                { label: t('app.rem.dueToYou'), value: rupees(due.toFixed(2)), tone: 'get', sub: t('app.rem.peopleCount', { count: owing.length }) },
                { label: t('app.rem.thisWeek'), value: String(thisWeek), tone: 'teal' },
              ]}
            />
            <UbChips<Show> testID="reminder-chips" chips={[
              ...buckets.map((b) => ({ value: b, label: t(`app.rem.chip.${b === 'late' ? 'overdue' : b === 'today' ? 'today' : 'upcoming'}`, { count: count(b) }) })),
              { value: 'not', label: t('app.rem.chip.not') }, { value: 'done', label: t('app.rem.chip.done') },
            ]} selected={show} onSelect={setPicked} />
          </>
        ) : null
      }
      footer={<>{sheet}<MoneyBookTabs /></>}
    >
      <ScrollView contentContainerStyle={[styles.list, !rows.length && styles.grow]}>
        {body}
        {rows.length ? <UbStatusBanner tone="muted" description={t('moneybook.remind.note')} /> : null}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, gap: 12 },
  grow: { flexGrow: 1 },
  // Components v2 (item 22): a 36 pt pill, still a button.
  badge: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center' },
});
