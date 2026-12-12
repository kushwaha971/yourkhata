import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useGreeting } from '../../businesses/components/useGreeting';

import { UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbText, UbTiles } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { useColours } from '../../../theme';
import { todayIst, daysBetweenIso } from '../../../utils/dates';
import { MoneyBookTabs } from '../components/MoneyBookTabs';
import { useRemind } from '../hooks/useRemind';
import { useMoneyBookNav } from '../navigation';
import { selectMoneyBook } from '../redux/moneybookSlice';
import { fetchOldDues } from '../redux/moneybookThunks';
import type { Person } from '../types';
import { rupees } from '../view-model/moneybookDisplay';

type Band = 'double' | 'days';

/**
 * Old dues, as the canvas draws it (Money Book screen 10): money to get with
 * no entry for a long time, in two bands — over 60 days and over 30 — each
 * person with Remind.
 */
export function OldDuesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useMoneyBookNav();
  const { oldDues, oldDuesStatus } = useAppSelector(selectMoneyBook);
  const today = useMemo(() => todayIst(), []);
  const [band, setBand] = useState<Band>('double');
  const load = useCallback(() => dispatch(fetchOldDues()), [dispatch]);
  const { remind, busyId } = useRemind();
  useEffect(() => {
    const request = load();
    return () => request.abort();
  }, [load]);

  // The owner's own number of days, from the server; 30 until it answers.
  const DAYS = oldDues?.days ?? 30;
  const sum = (rows: readonly Person[]) => (rows.reduce((s, p) => s + Math.round(Number(p.balance) * 100), 0) / 100).toFixed(2);
  const older = oldDues?.overDouble ?? [];
  const olderIds = new Set(older.map((p) => p.id));
  const between = (oldDues?.overDays ?? []).filter((p) => !olderIds.has(p.id));
  const rows = band === 'double' ? older : between;

  const body = (() => {
    if (!oldDues && oldDuesStatus === 'failed')
      return <UbEmptyState icon="wifi" tone="give" alert title={t('app.common.error')} description={t('app.common.errorBody')} action={<UbButton fullWidth onPress={() => void load()}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!oldDues) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    if (!rows.length) return <UbEmptyState icon="check" tone="get" title={t('app.od.empty.title')} description={t('app.od.empty.body', { days: band === 'double' ? DAYS * 2 : DAYS })} />;
    return (
      <View>
        {rows.map((p, i) => (
          <UbListRow
            key={p.id}
            testID="old-due-row"
            title={p.name}
            sub={p.lastEntryDate ? t('app.od.quiet', { count: daysBetweenIso(p.lastEntryDate, today) }) : t('app.od.never')}
            avatar={p.name}
            tone="get"
            amount={rupees(p.balance)}
            amountWord={t('moneybook.side.get')}
            first={i === 0}
            last={i === rows.length - 1}
            onPress={() => nav.push({ name: 'person', id: p.id })}
            trailing={
              p.mobile ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`${t('app.person.remind')} ${p.name}`} disabled={busyId === p.id} onPress={() => void remind(p)} style={[styles.badge, { backgroundColor: colours.getBg }]} hitSlop={8}>
                  <UbText variant="badge" tone="get">
                    {t('app.person.remind')}
                  </UbText>
                </Pressable>
              ) : null
            }
          />
        ))}
      </View>
    );
  })();

  const { greeting, sheet } = useGreeting({ title: t('app.mb.title'), onProfile: () => nav.push({ name: 'profile' }) });
  return (
    <UbScreen
      testID="screen-old-dues"
      account={{ ...greeting, icons: [] }}
      title={t('app.tab.oldDues')}
      header={
        oldDues ? (
          <>
            <UbTiles
              tiles={[
                { label: t('app.od.over', { days: DAYS * 2 }), value: rupees(sum(older)), tone: 'give', sub: t('app.rem.peopleCount', { count: older.length }) },
                { label: t('app.od.over', { days: DAYS }), value: rupees(sum(between)), tone: 'warn', sub: t('app.rem.peopleCount', { count: between.length }) },
              ]}
            />
            <UbChips
              chips={[
                { value: 'double', label: t('app.od.chip.older', { days: DAYS * 2 }) },
                { value: 'days', label: t('app.od.chip.all', { days: DAYS }) },
              ]}
              selected={band}
              onSelect={setBand}
            />
          </>
        ) : null
      }
      footer={<>{sheet}<MoneyBookTabs /></>}
    >
      <ScrollView contentContainerStyle={[styles.list, !rows.length && styles.grow]}>{body}</ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, gap: 12 },
  grow: { flexGrow: 1 },
  // Components v2 (item 22): a 36 pt pill, still a button.
  badge: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center' },
});
