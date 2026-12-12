import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { UbActionSheet, UbButton, UbEmptyState, UbField, UbHeroHeader, UbListRow, UbSheetOption, UbSkeleton, UbText, UbToggleRow } from '../../../design-system';
import { snackbarShown } from '../../../store/snackbarSlice';
import { newEntryKey } from '../api/moneybookService';
import type { Entry } from '../types';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatMobile } from '../../auth/view-model/authDisplay';
import { useRemind } from '../hooks/useRemind';
import { useMoneyBookNav } from '../navigation';
import { selectMoneyBook, showRemovedSet } from '../redux/moneybookSlice';
import { fetchPersonBook, setPersonPromise, takeBackEntry } from '../redux/moneybookThunks';
import { addDaysIso, promiseBucket, balanceWords, byDay, shortDate, dayLabel, rupees, sideOf, timeOfDay } from '../view-model/moneybookDisplay';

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
  const insets = useSafeAreaInsets();
  const nav = useMoneyBookNav();
  const { person, entries, entriesTotal, personStatus, showRemoved } = useAppSelector(selectMoneyBook);
  // The website's ⋯ on an entry: Change or Remove, the old one kept, marked removed.
  const [acting, setActing] = useState<Entry | null>(null);
  const [removing, setRemoving] = useState<Entry | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [promising, setPromising] = useState(false);
  const removeKey = useRef(newEntryKey());
  const today = useMemo(() => todayIst(), []);
  const { remind, busyId } = useRemind();

  useEffect(() => {
    const request = dispatch(fetchPersonBook(id));
    return () => request.abort();
  }, [dispatch, id, showRemoved]);

  const remove = async (): Promise<void> => {
    if (!removing) return;
    setBusy(true);
    const result = await dispatch(takeBackEntry({ entryId: removing.id, reason: reason.trim(), key: removeKey.current }));
    setBusy(false);
    if (takeBackEntry.fulfilled.match(result)) {
      removeKey.current = newEntryKey();
      setRemoving(null);
      setReason('');
      dispatch(snackbarShown({ message: t('moneybook.entry.removed', { balance: balanceWords(result.payload.balance, t) }) }));
      void dispatch(fetchPersonBook(id));
    } else dispatch(snackbarShown({ message: result.payload?.message ?? t('moneybook.entry.error') }));
  };
  const entryLine = (e: Entry) => `${e.kind === 'gave' ? t('app.entry.gave') : t('app.entry.got')} · ${rupees(e.amount)}${e.note ? ` · ${e.note}` : ''}`;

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
    const toggle = (
      <View key="toggle" style={styles.toggle}>
        <UbText variant="fieldLabel" tone="ink2">
          {t('moneybook.entries.count', { count: entriesTotal })}
        </UbText>
        <UbToggleRow testID="person-show-removed" label={t('moneybook.entries.showRemoved')} value={showRemoved} onChange={(next) => dispatch(showRemovedSet(next))} />
      </View>
    );
    if (!entries.length && showRemoved) return toggle;
    if (!entries.length) return <UbEmptyState icon="book" title={t('app.person.empty.title')} description={t('app.person.empty.body')} />;
    return [toggle, ...groups.map((group) => (
      <View key={group.day} style={styles.group}>
        <UbText variant="sectionHead" tone="ink2" style={styles.head}>
          {dayLabel(group.day, today, t)}
        </UbText>
        <View>
          {group.rows.map((entry, i) => {
            const word = entry.kind === 'gave' ? t('app.entry.gave') : t('app.entry.got');
            const time = timeOfDay(entry.createdAt);
            const removed = entry.status === 'removed';
            const balance = entry.balanceAfter ? t('app.entry.balanceAfter', { amount: rupees(entry.balanceAfter) }) : '';
            // With no note the time is the title: "You gave" as title AND as the amount's word read twice (LED-01).
            // A removal row has no note: it is titled by its reason, never by a time over a "You got" nobody made (LED-03).
            const title = entry.note || (removed && entry.reason) || time;
            const sub = removed
              ? [title === time ? '' : time, t('moneybook.entries.removed')].filter(Boolean).join(' · ')
              : entry.note
                ? [time, balance].filter(Boolean).join(' · ')
                : balance;
            return (
              <UbListRow
                key={entry.id}
                testID="person-entry"
                title={title}
                sub={sub}
                tone={removed ? 'muted' : entry.kind === 'gave' ? 'give' : 'get'}
                amount={rupees(entry.amount)}
                amountWord={word}
                struck={removed}
                onPress={removed ? undefined : () => setActing(entry)}
                first={i === 0}
                last={i === group.rows.length - 1}
              />
            );
          })}
        </View>
      </View>
    ))];
  })();

  return (
    <View testID="screen-person" style={[styles.fill, { backgroundColor: colours.canvas }]}>
      <UbHeroHeader
        name={shown?.name ?? ''}
        // The website's line under the name: "+91 98260 44556 · since 3 Nov".
        sub={shown ? [shown.mobile ? formatMobile(`+91${shown.mobile.slice(-10)}`) : '', shown.since ? t('moneybook.person.since', { date: shortDate(shown.since, today) }) : ''].filter(Boolean).join(' · ') || undefined : undefined}
        // "To get from Ramesh" / "Settled with Ramesh": the balance in words with the first name (I2).
        label={shown ? t(side === 'get' ? 'moneybook.person.toGetFrom' : side === 'give' ? 'moneybook.person.toGiveTo' : 'moneybook.person.settledWith', { name: shown.name.split(' ')[0] ?? shown.name }) : ''}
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
      {/* The website's phone quick actions (Report, Call) and its ⋯ (Edit person, Report). */}
      {shown ? (
        <View style={[styles.quick, { backgroundColor: colours.surface, borderBottomColor: colours.line }]}>
          <View style={styles.half}>
            <UbButton testID="person-report" variant="outline" fullWidth onPress={() => nav.push({ name: 'personReport', id, personName: shown.name })}>
              {t('moneybook.person.report')}
            </UbButton>
          </View>
          {shown.mobile ? (
            <View style={styles.half}>
              <UbButton testID="person-call" variant="outline" fullWidth onPress={() => void Linking.openURL(`tel:+91${shown.mobile.replace(/\D/g, '').slice(-10)}`)}>
                {t('moneybook.person.call')}
              </UbButton>
            </View>
          ) : null}
          <View style={styles.half}>
            <UbButton testID="person-more" variant="outline" fullWidth onPress={() => setMenu(true)}>
              {t('moneybook.person.more')}
            </UbButton>
          </View>
        </View>
      ) : null}
      {/* The day they promised to pay (owner, 11 Dec): what Reminders sorts into late, today and coming. */}
      {shown && side === 'get' ? (
        <Pressable testID="person-promise" accessibilityRole="button" onPress={() => setPromising(true)}
          style={[styles.promise, { backgroundColor: colours.surface, borderBottomColor: colours.line }]}>
          <UbText variant="body" tone={promiseBucket(shown, today) === 'late' ? 'give' : shown.promiseOn ? 'ink' : 'teal'}>
            {shown.promiseOn
              ? t(promiseBucket(shown, today) === 'late' ? 'app.promise.late' : 'app.promise.on', { date: shortDate(shown.promiseOn, today) })
              : t('app.promise.add')}
          </UbText>
        </Pressable>
      ) : null}
      <ScrollView contentContainerStyle={[styles.list, !entries.length && styles.grow]}>{body}</ScrollView>
      <View style={[styles.footer, { backgroundColor: colours.surface, borderTopColor: colours.line, paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
        <View style={styles.dual}>
          <UbButton testID="person-gave" variant="give" style={styles.half} disabled={!shown} onPress={() => nav.push({ name: 'entry', personId: id, kind: 'gave' })}>
            {t('app.entry.gaveBtn')}
          </UbButton>
          <UbButton testID="person-got" variant="get" style={styles.half} disabled={!shown} onPress={() => nav.push({ name: 'entry', personId: id, kind: 'got' })}>
            {t('app.entry.gotBtn')}
          </UbButton>
        </View>
      </View>
      <UbActionSheet open={promising} onClose={() => setPromising(false)} title={t('app.promise.title')} closeLabel={t('moneybook.common.close')}>
        {[0, 1, 3, 7, 15, 30].map((n) => {
          const day = addDaysIso(today, n);
          return (
            <UbSheetOption key={n} testID={`promise-${n}`} selected={shown?.promiseOn === day}
              label={n === 0 ? t('app.promise.today') : n === 1 ? t('app.promise.tomorrow') : shortDate(day, today)}
              onPress={() => { setPromising(false); void dispatch(setPersonPromise({ id, day })); }} />
          );
        })}
        {shown?.promiseOn ? (
          <UbSheetOption testID="promise-clear" selected={false} label={t('app.promise.clear')}
            onPress={() => { setPromising(false); void dispatch(setPersonPromise({ id, day: null })); }} />
        ) : null}
      </UbActionSheet>
      <UbActionSheet open={menu} onClose={() => setMenu(false)} title={shown?.name ?? ''} closeLabel={t('moneybook.common.close')}>
        <UbSheetOption
          testID="person-edit"
          label={t('moneybook.person.edit')}
          selected={false}
          onPress={() => {
            setMenu(false);
            if (shown) nav.push({ name: 'addPerson', edit: shown });
          }}
        />
        <UbSheetOption
          testID="person-menu-report"
          label={t('moneybook.person.report')}
          selected={false}
          onPress={() => {
            setMenu(false);
            if (shown) nav.push({ name: 'personReport', id, personName: shown.name });
          }}
        />
      </UbActionSheet>
      <UbActionSheet open={!!acting} onClose={() => setActing(null)} title={t('moneybook.entry.actions')} closeLabel={t('moneybook.common.close')}>
        <UbSheetOption
          testID="entry-change"
          label={t('moneybook.entry.change')}
          selected={false}
          onPress={() => {
            const e = acting;
            setActing(null);
            if (e) nav.push({ name: 'entry', personId: id, kind: e.kind, replace: e });
          }}
        />
        <UbSheetOption
          testID="entry-remove"
          label={t('moneybook.entry.remove')}
          selected={false}
          onPress={() => {
            setRemoving(acting);
            setActing(null);
          }}
        />
        <UbText variant="caption" tone="muted" style={styles.note}>
          {t('moneybook.entry.keepsHistory')}
        </UbText>
      </UbActionSheet>
      <UbActionSheet
        open={!!removing}
        onClose={() => setRemoving(null)}
        title={t('moneybook.entry.remove')}
        closeLabel={t('moneybook.common.close')}
        footer={
          <UbButton testID="entry-remove-confirm" variant="give" fullWidth busy={busy} onPress={() => void remove()}>
            {t('moneybook.entry.removeConfirm')}
          </UbButton>
        }
      >
        <UbText variant="body" tone="ink2">
          {removing ? entryLine(removing) : ''}
        </UbText>
        <UbField testID="entry-reason" label={t('moneybook.entry.reason')} placeholder={t('moneybook.entry.reasonHint')} value={reason} onChangeText={setReason} maxLength={200} />
        <UbText variant="caption" tone="muted">
          {t('moneybook.entry.keepsHistory')}
        </UbText>
      </UbActionSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  grow: { flexGrow: 1 },
  group: { gap: 6 },
  head: { marginHorizontal: 4, marginTop: 4 },
  footer: { paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1 },
  dual: { flexDirection: 'row', gap: 10 },
  half: { flex: 1 },
  toggle: { gap: 8 },
  quick: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  note: { paddingHorizontal: 4, paddingTop: 4 },
  promise: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderBottomWidth: 1 },
});
