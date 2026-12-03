import { useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbHeroHeader, UbListRow, UbSkeleton, UbText } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatMobile } from '../../auth/view-model/authDisplay';
import { useRemind } from '../hooks/useRemind';
import { useMoneyBookNav } from '../navigation';
import { selectMoneyBook } from '../redux/moneybookSlice';
import { fetchPersonBook } from '../redux/moneybookThunks';
import { byDay, dayLabel, rupees, sideOf, timeOfDay } from '../view-model/moneybookDisplay';

/**
 * One person's book, as the canvas draws it (Money Book screen 6): the teal
 * header with what you will get or give and Remind, the entries grouped by
 * day — each with its note, time and the balance after it — and the two
 * money buttons, You gave in red and You got in green, on the thumb line.
 */
export function PersonScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useMoneyBookNav();
  const { person, entries, personStatus } = useAppSelector(selectMoneyBook);
  const today = useMemo(() => todayIst(), []);
  const { remind, busyId } = useRemind();

  useEffect(() => {
    const request = dispatch(fetchPersonBook(id));
    return () => request.abort();
  }, [dispatch, id]);

  const shown = person?.id === id ? person : null;
  const side = shown ? sideOf(shown.balance) : 'settled';
  const groups = useMemo(() => byDay(entries), [entries]);

  const body = (() => {
    if (!shown && personStatus === 'failed')
      return (
        <UbEmptyState
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton fullWidth onPress={() => dispatch(fetchPersonBook(id))}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!shown) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    if (!entries.length) return <UbEmptyState icon="book" title={t('app.person.empty.title')} description={t('app.person.empty.body')} />;
    return groups.map((group) => (
      <View key={group.day} style={styles.group}>
        <UbText variant="sectionHead" tone="ink2" style={styles.head}>
          {dayLabel(group.day, today, t)}
        </UbText>
        <View>
          {group.rows.map((entry, i) => {
            const word = entry.kind === 'gave' ? t('app.entry.gave') : t('app.entry.got');
            const time = timeOfDay(entry.createdAt);
            const balance = entry.balanceAfter ? t('app.entry.balanceAfter', { amount: rupees(entry.balanceAfter) }) : '';
            // With no note the time is the title: "You gave" as title AND as the amount's word read twice (LED-01).
            const title = entry.note || time;
            const sub = entry.note ? [time, balance].filter(Boolean).join(' · ') : balance;
            return (
              <UbListRow
                key={entry.id}
                testID="person-entry"
                title={title}
                sub={sub}
                tone={entry.kind === 'gave' ? 'give' : 'get'}
                amount={rupees(entry.amount)}
                amountWord={word}
                first={i === 0}
                last={i === group.rows.length - 1}
              />
            );
          })}
        </View>
      </View>
    ));
  })();

  return (
    <View testID="screen-person" style={[styles.fill, { backgroundColor: colours.canvas }]}>
      <UbHeroHeader
        name={shown?.name ?? ''}
        sub={shown?.mobile ? formatMobile(`+91${shown.mobile.slice(-10)}`) : undefined}
        label={side === 'get' ? t('app.person.willGet') : side === 'give' ? t('app.person.willGive') : t('app.person.settled')}
        value={shown ? rupees(shown.balance) : '…'}
        tone={side === 'get' ? 'get' : side === 'give' ? 'give' : 'muted'}
        backLabel={t('moneybook.common.back')}
        onBack={nav.pop}
        action={
          shown && side === 'get' && busyId !== shown.id
            ? { label: t('app.person.remind'), onPress: () => void remind(shown), testID: 'person-remind' }
            : undefined
        }
      />
      <ScrollView contentContainerStyle={[styles.list, !entries.length && styles.grow]}>{body}</ScrollView>
      <View style={[styles.footer, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
        <View style={styles.dual}>
          <UbButton testID="person-gave" variant="give" style={styles.half} disabled={!shown} onPress={() => nav.push({ name: 'entry', personId: id, kind: 'gave' })}>
            {t('app.entry.gaveBtn')}
          </UbButton>
          <UbButton testID="person-got" variant="get" style={styles.half} disabled={!shown} onPress={() => nav.push({ name: 'entry', personId: id, kind: 'got' })}>
            {t('app.entry.gotBtn')}
          </UbButton>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  grow: { flexGrow: 1 },
  group: { gap: 6 },
  head: { marginHorizontal: 4, marginTop: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 30, borderTopWidth: 1 },
  dual: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
});
