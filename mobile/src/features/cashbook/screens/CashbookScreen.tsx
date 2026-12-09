import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSection,
  UbSkeleton,
  UbStatusBanner,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import type { ExpensePreset } from '../../expenses/types';
import { resolvePreset } from '../../expenses/view-model/expenseDisplay';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import {
  countDifference,
  getCashbook,
  type BucketFilter,
  type Cashbook,
  type CashFigures,
  type CashRow,
} from '../api/cashbookService';

const PRESETS: readonly ExpensePreset[] = [
  'today',
  'yesterday',
  'thisWeek',
  'thisMonth',
  'lastMonth',
];
const BUCKETS: readonly BucketFilter[] = ['all', 'cash', 'bank'];

/**
 * Cash book, dev's `/cashbook` (EXP-03): money by your records for the
 * bucket, Close the day on today's view (counted cash against the drawer,
 * with "Add the missing expense" when short — a count that is not saved),
 * every row as Time · What · In/Out with search over what was read, and
 * under More details the period, the bucket, the four figures and the
 * share of what was spent. A book that never moved money is one sentence.
 */
export function CashbookScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useBusinessNav();
  const canAdd = usePermissions().can('expenses.expense.write');
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<ExpensePreset>('thisMonth');
  const [bucket, setBucket] = useState<BucketFilter>('all');
  const [book, setBook] = useState<Cashbook | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [counted, setCounted] = useState('');
  const [search, setSearch] = useState('');
  const [more, setMore] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getCashbook({ ...resolvePreset(preset, today), bucket }, signal)
        .then(b => {
          setBook(b);
          setFailed(null);
        })
        .catch(thrown => {
          if (signal?.aborted) return;
          const e = toApiError(thrown);
          // A till-scoped member is refused anything wider than today's cash: ask for that instead (FR-13).
          if (e.status === 403)
            return getCashbook(null, signal).then(setBook, () =>
              setFailed('error'),
            );
          setFailed(e.status === 0 ? 'offline' : 'error');
        })
        .finally(() => setLoading(false));
    },
    [preset, bucket, today],
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (book) markReady('cashbook');
  }, [book]);

  const value = (f: CashFigures) =>
    (bucket === 'all' ? f.total : f[bucket]) ?? f.total;
  /** The web's `rowLabel` (CashbookDayCard). */
  const label = (row: CashRow): string => {
    if (row.sourceType === 'expense')
      return t('cashbook.row.expenseOf', {
        name: row.note.trim() || row.category || t('cashbook.row.expense'),
      });
    if (row.sourceType === 'payment' && row.direction === 'out')
      return row.party
        ? t('cashbook.row.paidTo', { name: row.party.name })
        : t('cashbook.row.paid');
    if (row.direction === 'in')
      return row.party
        ? t('cashbook.row.receivedFrom', { name: row.party.name })
        : t('cashbook.row.received');
    return row.party
      ? t('cashbook.row.givenTo', { name: row.party.name })
      : t('cashbook.row.given');
  };
  const isToday = book?.range.dateTo === today;
  const expected = book?.range.closing.cash ?? null;
  const diff = expected !== null ? countDifference(expected, counted) : null;
  const below = book ? Number(value(book.range.closing)) < 0 : false;
  // The share of what was SPENT, not of all money out (web: supplier payments made every category read "1%").
  const spent = book
    ? book.byCategory.reduce((a, c) => a + Number(c.amount), 0)
    : 0;
  // Owner, 12 Oct 2026: a business that has never moved money sees one sentence and one button.
  const emptyBook = !!book && book.hasAny === false && book.days.length === 0;
  const needle = search.trim().toLowerCase();
  const days = (book?.days ?? [])
    .map(day => ({
      day,
      rows: needle
        ? day.rows.filter(r =>
            [label(r), r.number, r.reference, r.party?.name]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .includes(needle),
          )
        : day.rows,
    }))
    .filter(d => d.rows.length > 0);
  const time = (at: string) => {
    const d = new Date(at);
    return Number.isNaN(d.getTime())
      ? ''
      : d.toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'Asia/Kolkata',
        });
  };
  const voided = book ? book.days.reduce((a, d) => a + d.voidedCount, 0) : 0;

  const body = (() => {
    if (!book && failed)
      return (
        <UbEmptyState
          testID="cashbook-error"
          icon="wifi"
          tone="give"
          alert
          title={t('cashbook.error.title')}
          description={t(
            failed === 'offline'
              ? 'common.network.offline'
              : 'cashbook.error.body',
          )}
          action={
            <UbButton testID="cashbook-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!book) return <UbSkeleton count={5} label={t('cashbook.loading')} />;
    if (emptyBook)
      return (
        <UbEmptyState
          testID="cashbook-first-use"
          icon="book"
          tone="muted"
          title={t('cashbook.empty.firstUse.title')}
          description={t('cashbook.empty.firstUse.body')}
          action={
            canAdd ? (
              <UbButton
                testID="cashbook-first-add"
                fullWidth
                onPress={() => nav.push({ name: 'expenseForm' })}
              >
                {t('cashbook.addExpense')}
              </UbButton>
            ) : undefined
          }
        />
      );
    return (
      <>
        {book.scope === 'today_cash' ? (
          <UbStatusBanner tone="info" title={t('cashbook.staffScope')} />
        ) : null}
        <UbSearchInput
          testID="cashbook-search"
          value={search}
          onChange={setSearch}
          placeholder={t('cashbook.search')}
          clearLabel={t('moneybook.common.close')}
        />
        <UbText testID="cashbook-records" variant="sectionHead" tabular>
          {t(`cashbook.records.${bucket}`, {
            amount: formatInr(value(book.range.closing)),
          })}
        </UbText>
        {below ? (
          <UbText variant="caption" tone="give">
            {t('cashbook.negative')}
          </UbText>
        ) : null}
        {isToday && expected !== null ? (
          <UbSection head={t('cashbook.closeDay')}>
            <View
              testID="close-the-day"
              style={[styles.card, { backgroundColor: colours.surface }]}
            >
              <UbText variant="body">
                {t('cashbook.expectedCash', { amount: formatInr(expected) })}
              </UbText>
              <UbField
                testID="cashbook-counted"
                label={t('cashbook.close.prompt')}
                placeholder={t('cashbook.countedCash.placeholder')}
                prefix="₹"
                value={counted}
                onChangeText={x =>
                  /^\d{0,10}(\.\d{0,2})?$/.test(x) && setCounted(x)
                }
                keyboardType="decimal-pad"
              />
              {diff ? (
                <View style={styles.result}>
                  <UbBadge
                    testID="cashbook-difference"
                    label={t(`cashbook.${diff.kind}`, {
                      amount: rupees(diff.amount).replace('₹', ''),
                    })}
                    tone={
                      diff.kind === 'matches'
                        ? 'get'
                        : diff.kind === 'short'
                        ? 'warn'
                        : 'info'
                    }
                  />
                  {diff.kind === 'short' && canAdd ? (
                    <UbButton
                      testID="cashbook-add-missing"
                      variant="outline"
                      onPress={() =>
                        nav.push({ name: 'expenseForm', amount: diff.amount })
                      }
                    >
                      {t('cashbook.close.addMissing')}
                    </UbButton>
                  ) : null}
                </View>
              ) : null}
              <UbText variant="caption" tone="muted">
                {t('cashbook.close.notSaved')}
              </UbText>
            </View>
          </UbSection>
        ) : null}
        {days.length === 0 ? (
          <UbEmptyState
            testID="cashbook-empty"
            icon="book"
            tone="muted"
            title={t('cashbook.empty.filtered')}
            description={t('cashbook.empty.body')}
          />
        ) : (
          <View testID="cashbook-day-rows">
            {days
              .flatMap(({ day, rows }) => rows.map(row => ({ day, row })))
              .map(({ day, row }, i, all) => (
                <UbListRow
                  key={row.id}
                  testID="cashbook-row"
                  title={label(row)}
                  // Today's rows show the time alone; older ones carry their date (web CashbookRows).
                  sub={
                    day.date === today
                      ? time(row.at)
                      : `${shortDate(day.date, today)}, ${time(row.at)}`
                  }
                  tone={row.direction === 'in' ? 'get' : 'give'}
                  amount={`${row.direction === 'in' ? '+' : '−'} ${rupees(
                    row.amount,
                  )}`}
                  accessibilityLabel={t('cashbook.row.open', {
                    label: label(row),
                  })}
                  chevron={row.sourceType === 'expense'}
                  onPress={
                    row.sourceType === 'expense'
                      ? () => nav.push({ name: 'expense', id: row.sourceId })
                      : undefined
                  }
                  first={i === 0}
                  last={i === all.length - 1}
                />
              ))}
          </View>
        )}
        {/* What the design's composition does not draw stays one tap away. */}
        <UbButton
          testID="cashbook-more"
          variant="text"
          onPress={() => setMore(m => !m)}
        >
          {t('cashbook.more')}
        </UbButton>
        {more ? (
          <View
            testID="cashbook-more-body"
            style={[styles.card, { backgroundColor: colours.surface }]}
          >
            {canAdd ? (
              <UbButton
                testID="cashbook-add-expense"
                variant="outline"
                onPress={() => nav.push({ name: 'expenseForm' })}
              >
                {t('cashbook.addExpense')}
              </UbButton>
            ) : null}
            {book.scope === 'full' ? (
              <>
                <UbChips<ExpensePreset>
                  testID="cashbook-period"
                  chips={PRESETS.map(p => ({
                    value: p,
                    label: t(`expenses.period.${p}`),
                  }))}
                  selected={preset}
                  onSelect={setPreset}
                />
                <UbChips<BucketFilter>
                  testID="cashbook-bucket"
                  chips={BUCKETS.map(b => ({
                    value: b,
                    label: t(`cashbook.bucket.${b}`),
                  }))}
                  selected={bucket}
                  onSelect={setBucket}
                />
              </>
            ) : null}
            <UbText testID="cashbook-figures" variant="body" tabular>
              {[
                `${t('cashbook.opening')} ${formatInr(
                  value(book.range.opening),
                )}`,
                `${t('cashbook.in')} ${formatInr(value(book.range.in))}`,
                `${t('cashbook.out')} ${formatInr(value(book.range.out))}`,
                `${t('cashbook.closing')} ${formatInr(
                  value(book.range.closing),
                )}`,
              ].join(' · ')}
            </UbText>
            {voided > 0 ? (
              <UbText variant="caption" tone="muted">
                {t('cashbook.voidedNote', { count: voided })}
              </UbText>
            ) : null}
            {book.scope === 'full'
              ? book.byCategory.map(c => (
                  <UbText key={c.name} testID="cashbook-share" variant="body">
                    {`${c.name} · ${formatInr(c.amount)} · ${
                      spent > 0
                        ? Math.round((Number(c.amount) / spent) * 100)
                        : 0
                    }%`}
                  </UbText>
                ))
              : null}
          </View>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-cashbook"
      kind="pushed"
      title={t('cashbook.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'cashbook-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={!!book && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  // Room under the last control: More details sat on the home bar's edge (emulator, 5 Dec).
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
  result: { gap: 8, alignItems: 'flex-start' },
});
