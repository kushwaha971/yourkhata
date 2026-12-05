import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbScreen, UbSection, UbSkeleton, UbText, UbTiles } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import type { ExpensePreset } from '../../expenses/types';
import { modeKey, resolvePreset } from '../../expenses/view-model/expenseDisplay';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { countDifference, getCashbook, type BucketFilter, type Cashbook, type CashFigures, type CashRow } from '../api/cashbookService';

const PRESETS: readonly ExpensePreset[] = ['today', 'yesterday', 'thisWeek', 'thisMonth', 'lastMonth'];
const BUCKETS: readonly BucketFilter[] = ['all', 'cash', 'bank'];

/**
 * Cashbook, the web's `/cashbook` (EXP-03): the period (This month first) and
 * Cash / Bank & UPI, the server's Opening, Money in, Money out and Closing,
 * Close the day on today's view (counted cash against the drawer), every day
 * with its rows and running balance, and where the money went.
 */
export function CashbookScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<ExpensePreset>('thisMonth');
  const [bucket, setBucket] = useState<BucketFilter>('all');
  const [book, setBook] = useState<Cashbook | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [counted, setCounted] = useState('');

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getCashbook({ ...resolvePreset(preset, today), bucket }, signal)
        .then((b) => {
          setBook(b);
          setFailed(null);
        })
        .catch((thrown) => {
          if (signal?.aborted) return;
          const e = toApiError(thrown);
          // A till-scoped member is refused anything wider than today's cash: ask for that instead (FR-13).
          if (e.status === 403) return getCashbook(null, signal).then(setBook, () => setFailed('error'));
          setFailed(e.status === 0 ? 'offline' : 'error');
        })
        .finally(() => setLoading(false));
    },
    [preset, bucket, today]
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (book) markReady('cashbook');
  }, [book]);

  const pick = (f: CashFigures) => formatInr((bucket === 'all' ? f.total : f[bucket]) ?? f.total);
  const label = (row: CashRow): string => {
    if (row.sourceType === 'expense') return row.note.trim() ? `${row.category ?? ''} — ${row.note.trim()}` : (row.category ?? t('cashbook.row.expense'));
    if (row.direction === 'in') return row.party ? t('cashbook.row.receivedFrom', { name: row.party.name }) : t('cashbook.row.received');
    return row.party ? t('cashbook.row.givenTo', { name: row.party.name }) : t('cashbook.row.given');
  };
  const isToday = book?.range.dateTo === today;
  const expected = book?.range.closing.cash ?? null;
  const diff = expected !== null ? countDifference(expected, counted) : null;
  const closingNegative = book ? Number((bucket === 'all' ? book.range.closing.total : book.range.closing[bucket]) ?? 0) < 0 : false;
  const outTotal = book ? Number(book.range.out.total) : 0;

  const body = (() => {
    if (!book && failed)
      return (
        <UbEmptyState
          testID="cashbook-error"
          icon="wifi"
          tone="give"
          alert
          title={t('cashbook.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'cashbook.error.body')}
          action={
            <UbButton testID="cashbook-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!book) return <UbSkeleton count={5} label={t('cashbook.loading')} />;
    return (
      <>
        {book.scope === 'today_cash' ? <UbBadge label={t('cashbook.staffScope')} tone="info" /> : null}
        <UbTiles
          testID="cashbook-flow"
          tiles={[
            { label: t('cashbook.in'), value: pick(book.range.in), tone: 'get', sub: t('cashbook.inRange') },
            { label: t('cashbook.out'), value: pick(book.range.out), tone: 'give', sub: t('cashbook.inRange') },
          ]}
        />
        <UbTiles
          testID="cashbook-balance"
          tiles={[
            { label: t('cashbook.opening'), value: pick(book.range.opening), tone: 'ink' },
            {
              label: t('cashbook.closing'),
              value: pick(book.range.closing),
              tone: closingNegative ? 'give' : 'get',
              sub: closingNegative ? t('cashbook.negative') : t('cashbook.asOn', { date: shortDate(book.range.dateTo, '') }),
            },
          ]}
        />
        <UbText variant="caption" tone="muted">
          {t('cashbook.openingSource')}
        </UbText>
        {isToday && expected !== null ? (
          <UbSection head={t('cashbook.closeDay')}>
            <View testID="close-the-day" style={[styles.card, { backgroundColor: colours.surface }]}>
              <UbText variant="body">{t('cashbook.expectedCash', { amount: formatInr(expected) })}</UbText>
              <UbField
                testID="cashbook-counted"
                label={t('cashbook.countedCash')}
                placeholder={t('cashbook.countedCash.placeholder')}
                prefix="₹"
                value={counted}
                onChangeText={(x) => /^\d{0,10}(\.\d{0,2})?$/.test(x) && setCounted(x)}
                keyboardType="decimal-pad"
              />
              {diff ? (
                <View style={styles.row}>
                  <UbBadge
                    testID="cashbook-difference"
                    label={t(`cashbook.${diff.kind}`, { amount: rupees(diff.amount).replace('₹', '') })}
                    tone={diff.kind === 'matches' ? 'get' : diff.kind === 'short' ? 'warn' : 'info'}
                  />
                  {diff.kind === 'short' ? (
                    <UbButton testID="cashbook-add-expense" variant="text" onPress={() => nav.push({ name: 'expenseForm' })}>
                      {t('cashbook.addExpense')}
                    </UbButton>
                  ) : null}
                </View>
              ) : null}
            </View>
          </UbSection>
        ) : null}
        <UbSection head={`${t('cashbook.days')} · ${book.days.length}`}>
          {book.days.length === 0 ? (
            <UbEmptyState testID="cashbook-empty" icon="book" tone="muted" title={t('cashbook.empty.filtered')} description={t('cashbook.empty.body')} />
          ) : (
            <View style={styles.days}>
              {book.days.map((day) => (
                <View key={day.date} testID="cashbook-day" style={styles.day}>
                  <UbText variant="rowTitle">{`${shortDate(day.date, today)} — ${t('cashbook.in')} ${formatInr(day.in.total)} · ${t('cashbook.out')} ${formatInr(day.out.total)}`}</UbText>
                  <View>
                    {day.rows.map((row, i) => {
                      const how = modeKey(row.mode, row.upiApp);
                      const caption = [row.sourceType === 'expense' ? row.party?.name : null, how ? t(how) : null, row.number, row.reference || null].filter(Boolean).join(' · ');
                      return (
                        <UbListRow
                          key={row.id}
                          testID="cashbook-row"
                          title={label(row)}
                          sub={caption || undefined}
                          // Under the amount, not in the caption: a phone cut "Cash after ₹3,950" to "₹3,9…" (emulator, 5 Dec).
                          amountWord={t(`cashbook.row.balance.${row.bucket}`, { amount: formatInr(row.runningAfter[row.bucket] ?? row.runningAfter.total) })}
                          amountWordMuted
                          tone={row.direction === 'in' ? 'get' : 'give'}
                          amount={`${row.direction === 'in' ? '+' : '−'} ${rupees(row.amount)}`}
                          first={i === 0}
                          last={i === day.rows.length - 1}
                        />
                      );
                    })}
                  </View>
                  <UbText variant="caption" tone={Number(day.closing.total) < 0 ? 'give' : 'muted'}>
                    {`${t('cashbook.opening')}: ${formatInr(day.opening.total)} · ${t('cashbook.closing')}: ${formatInr(day.closing.total)}`}
                  </UbText>
                  {day.voidedCount > 0 ? (
                    <UbText variant="caption" tone="muted">
                      {`${t('expenses.void.badge')} · ${day.voidedCount}`}
                    </UbText>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </UbSection>
        {book.scope === 'full' && book.byCategory.length ? (
          <UbSection head={t('cashbook.whereMoneyWent')}>
            <View style={[styles.card, { backgroundColor: colours.surface }]}>
              {book.byCategory.map((c) => (
                <UbText key={c.name} testID="cashbook-share" variant="body">
                  {`${t('cashbook.share', { name: c.name, percent: outTotal > 0 ? Math.round((Number(c.amount) / outTotal) * 100) : 0 })} · ${rupees(c.amount)}`}
                </UbText>
              ))}
            </View>
          </UbSection>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-cashbook" kind="pushed" title={t('cashbook.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'cashbook-back' }}>
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={!!book && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        {book?.scope !== 'today_cash' ? (
          <>
            <UbChips<ExpensePreset> testID="cashbook-period" chips={PRESETS.map((p) => ({ value: p, label: t(`expenses.period.${p}`) }))} selected={preset} onSelect={setPreset} />
            <UbChips<BucketFilter> testID="cashbook-bucket" chips={BUCKETS.map((b) => ({ value: b, label: t(`cashbook.bucket.${b}`) }))} selected={bucket} onSelect={setBucket} />
          </>
        ) : null}
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  days: { gap: 16 },
  day: { gap: 8 },
});
