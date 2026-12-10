import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbEmptyState, UbIcon, UbListRow, UbScreen, UbSheetOption, UbSkeleton, UbText, UbTiles } from '../../../design-system';
import { useMoneyBookNav } from '../navigation';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { MoneyBookTabs } from '../components/MoneyBookTabs';
import { selectMoneyBook } from '../redux/moneybookSlice';
import { fetchReport } from '../redux/moneybookThunks';
import { monthLabel, rupees, shortDate } from '../view-model/moneybookDisplay';

type Period = 'thisMonth' | 'lastMonth' | 'thisWeek' | 'all';
const PERIODS: readonly Period[] = ['thisMonth', 'lastMonth', 'thisWeek', 'all'];

const iso = (d: Date): string => d.toISOString().slice(0, 10);
export const rangeOf = (period: Period, today: string): { from: string; to: string } => {
  const [y, m] = today.split('-').map(Number) as [number, number];
  if (period === 'thisMonth') return { from: `${today.slice(0, 7)}-01`, to: today };
  if (period === 'lastMonth') {
    const first = new Date(Date.UTC(y, m - 2, 1));
    const last = new Date(Date.UTC(y, m - 1, 0));
    return { from: iso(first), to: iso(last) };
  }
  if (period === 'thisWeek') return { from: iso(new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000)), to: today };
  return { from: '2000-01-01', to: today };
};

/**
 * Report, as the canvas draws it (Money Book screen 9): the period, You gave
 * and You got, what you got week by week, and who you gave most to. Share
 * sends the summary as text from the phone's own share sheet.
 */
export function ReportScreen({ person }: Readonly<{ /** One person's report, pushed from their page. */ person?: { id: string; name: string } }> = {}): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const { report, reportStatus } = useAppSelector(selectMoneyBook);
  const today = useMemo(() => todayIst(), []);
  const [period, setPeriod] = useState<Period>('thisMonth');
  const [picking, setPicking] = useState(false);
  const nav = useMoneyBookNav();
  const range = useMemo(() => ({ ...rangeOf(period, today), ...(person ? { person: person.id } : {}) }), [period, today, person]);
  const load = useCallback(() => dispatch(fetchReport(range)), [dispatch, range]);
  useEffect(() => {
    const request = load();
    return () => request.abort();
  }, [load]);

  const periodLabel = (p: Period): string =>
    p === 'thisMonth' ? t('app.rep.thisMonth', { month: monthLabel(today) }) : p === 'lastMonth' ? t('app.rep.lastMonth', { month: monthLabel(rangeOf('lastMonth', today).from) }) : p === 'thisWeek' ? t('app.rep.thisWeek') : t('app.rep.all');

  // Week by week, from the rows in the period: what came in, split into up to four weeks back from its end.
  const bars = useMemo(() => {
    const end = Date.parse(`${range.to}T00:00:00Z`);
    const weeks = [0, 0, 0, 0];
    for (const e of report?.rows ?? []) {
      if (e.kind !== 'got') continue;
      const back = Math.floor((end - Date.parse(`${e.entryDate}T00:00:00Z`)) / (7 * 86_400_000));
      if (back >= 0 && back < 4) weeks[3 - back]! += Number(e.amount);
    }
    const max = Math.max(1, ...weeks);
    return weeks.map((v, i) => ({ label: t('app.week', { n: i + 1 }), height: Math.round((v / max) * 96) }));
  }, [report, range.to, t]);

  const mostGiven = useMemo(() => {
    const by = new Map<string, { name: string; total: number; count: number }>();
    for (const e of report?.rows ?? []) {
      if (e.kind !== 'gave') continue;
      const row = by.get(e.personId) ?? { name: e.personName, total: 0, count: 0 };
      row.total += Number(e.amount);
      row.count += 1;
      by.set(e.personId, row);
    }
    return [...by.values()].sort((a, b) => b.total - a.total).slice(0, 5);
  }, [report]);

  const share = () => {
    if (!report) return;
    void Share.share({ message: t('app.rep.shareText', { period: periodLabel(period), gave: rupees(report.summary.youGave), got: rupees(report.summary.youGot) }) });
  };

  const body = (() => {
    if (!report && reportStatus === 'failed')
      return <UbEmptyState icon="wifi" tone="give" alert title={t('app.common.error')} description={t('app.common.errorBody')} action={<UbButton fullWidth onPress={() => void load()}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!report || reportStatus === 'loading') return <UbSkeleton count={3} label={t('app.common.loading')} />;
    if (!report.total) return <UbEmptyState icon="chart" tone="muted" title={t('app.rep.empty.title')} description={t('app.rep.empty.body')} />;
    return (
      <>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead" tone="muted">
            {t('app.rep.bars')}
          </UbText>
          <View style={styles.bars}>
            {bars.map((b) => (
              <View key={b.label} style={styles.barCol}>
                <View style={[styles.bar, { height: Math.max(2, b.height), backgroundColor: BRAND.teal }]} />
                <UbText variant="small" tone="muted">
                  {b.label}
                </UbText>
              </View>
            ))}
          </View>
        </View>
        {person && report.rows.length ? (
          <View testID="report-entries">
            {report.rows.map((e, i) => (
              <UbListRow key={e.id} testID="report-entry" title={e.note || shortDate(e.entryDate, today)} sub={e.note ? shortDate(e.entryDate, today) : undefined} tone={e.kind === 'gave' ? 'give' : 'get'} amount={rupees(e.amount)} amountWord={t(e.kind === 'gave' ? 'app.entry.gave' : 'app.entry.got')} first={i === 0} last={i === report.rows.length - 1} />
            ))}
          </View>
        ) : null}
        {!person && mostGiven.length ? (
          <View style={styles.group}>
            <UbText variant="sectionHead" tone="ink2" style={styles.head}>
              {t('app.rep.mostGiven')}
            </UbText>
            <View>
              {mostGiven.map((r, i) => (
                <UbListRow key={r.name + i} title={r.name} sub={t('app.rep.entries', { count: r.count })} avatar={r.name} tone="give" amount={rupees(r.total.toFixed(2))} first={i === 0} last={i === mostGiven.length - 1} />
              ))}
            </View>
          </View>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-report"
      title={person ? `${t('moneybook.person.report')} · ${person.name}` : t('app.tab.report')}
      {...(person ? { kind: 'pushed' as const, back: { label: t('moneybook.common.back'), onPress: nav.pop, testID: 'report-back' } } : {})}
      header={
        <>
          <Pressable testID="report-period" accessibilityRole="button" onPress={() => setPicking(true)} style={[styles.period, { backgroundColor: colours.surface }]}>
            <UbText variant="rowTitle">{periodLabel(period)}</UbText>
            <View style={[styles.chev, { backgroundColor: colours.fill }]}>
              <UbIcon name="down" size={18} color={colours.ink} />
            </View>
          </Pressable>
          {report ? (
            <UbTiles
              tiles={[
                { label: t('app.rep.gave'), value: rupees(report.summary.youGave), tone: 'give' },
                { label: t('app.rep.got'), value: rupees(report.summary.youGot), tone: 'get' },
              ]}
            />
          ) : null}
        </>
      }
      footer={person ? undefined : <MoneyBookTabs />}
    >
      <ScrollView contentContainerStyle={[styles.list, !report?.total && styles.grow]}>
        {body}
        {report?.total ? (
          <UbButton testID="report-share" variant="teal" fullWidth onPress={share}>
            {t('app.rep.share')}
          </UbButton>
        ) : null}
      </ScrollView>
      <UbActionSheet open={picking} onClose={() => setPicking(false)} title={t('app.rep.show')} closeLabel={t('moneybook.common.close')}>
        {PERIODS.map((p) => (
          <UbSheetOption
            key={p}
            label={periodLabel(p)}
            selected={p === period}
            onPress={() => {
              setPeriod(p);
              setPicking(false);
            }}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, gap: 12 },
  grow: { flexGrow: 1 },
  // Components v2 (items 17, 19): the period is a pill picker, the chart a card with no outline.
  period: { height: 56, borderRadius: 28, paddingLeft: 20, paddingRight: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: { borderRadius: 20, padding: 16, gap: 10 },
  chev: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  bars: { height: 120, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  bar: { width: '100%', borderTopLeftRadius: 6, borderTopRightRadius: 6, borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
  group: { gap: 6 },
  head: { marginHorizontal: 4 },
});
