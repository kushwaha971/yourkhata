import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbText, UbTiles, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import type { ExpensePreset } from '../../expenses/types';
import { resolvePreset } from '../../expenses/view-model/expenseDisplay';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { getDayBook, rowAmount, rowWhat, rowWhich, TYPE_FILTERS, type DayBook, type TypeFilter } from '../api/dayBookService';
import { useListExport } from '../../exports/useListExport';
import { dayBookParams } from '../api/dayBookService';

const PRESETS: readonly ExpensePreset[] = ['today', 'yesterday', 'thisWeek', 'thisMonth', 'lastMonth'];

/**
 * Day book, dev's `/reports/day-book`: everything recorded in the period
 * (Today first) in the order it happened — bills, payments, expenses, khata
 * entries and stock adjustments — narrowed by type, cancelled ones on
 * request; the server's money in and out, the cash and bank at close when
 * this member may see balances, and each line in dev's words.
 */
export function DayBookScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<ExpensePreset>('today');
  const [types, setTypes] = useState<TypeFilter[]>([]);
  const [includeVoid, setIncludeVoid] = useState(false);
  const [book, setBook] = useState<DayBook | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | null>(null);
  const [loading, setLoading] = useState(false);
  const exportIcon = useListExport('/reports/day-book', dayBookParams({ ...resolvePreset(preset, today), types, includeVoid }), { permission: 'reports.export', empty: book ? !book.rows.length : true });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getDayBook({ ...resolvePreset(preset, today), types, includeVoid }, signal)
        .then((b) => {
          setBook(b);
          setFailed(null);
        })
        .catch((thrown) => !signal?.aborted && setFailed(toApiError(thrown).status === 0 ? 'offline' : 'error'))
        .finally(() => setLoading(false));
    },
    [preset, types, includeVoid, today]
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (book) markReady('day-book');
  }, [book]);

  const body = (() => {
    if (!book && failed)
      return (
        <UbEmptyState
          testID="day-book-error"
          icon="wifi"
          tone="give"
          alert
          title={t('reports.daybook.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'app.common.errorBody')}
          action={
            <UbButton testID="day-book-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!book) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    if (book.rows.length === 0)
      return types.length ? (
        <UbEmptyState testID="day-book-filtered" icon="search" tone="muted" title={t('reports.daybook.empty.title')} description={t('reports.daybook.empty.filtered')} />
      ) : (
        <UbEmptyState
          testID="day-book-empty"
          icon="book"
          tone="muted"
          title={t(preset === 'today' ? 'reports.daybook.empty.todayTitle' : 'reports.daybook.empty.title')}
          description={t(preset === 'today' ? 'reports.daybook.empty.todayBody' : 'reports.daybook.empty.body')}
        />
      );
    // Grouped by date, newest band as the server ordered them.
    const days = Array.from(new Set(book.rows.map((r) => r.date)));
    return (
      <>
        <UbTiles
          testID="day-book-money"
          tiles={[
            { label: t('reports.daybook.moneyIn'), value: formatInr(book.moneyIn), tone: 'get' },
            { label: t('reports.daybook.moneyOut'), value: formatInr(book.moneyOut), tone: 'give' },
          ]}
        />
        {book.closing ? (
          <UbTiles
            testID="day-book-closing"
            tiles={[
              { label: t('reports.daybook.closingCash'), value: formatInr(book.closing.cash), tone: 'ink' },
              { label: t('reports.daybook.closingBank'), value: formatInr(book.closing.bank), tone: 'ink' },
            ]}
          />
        ) : null}
        <UbText variant="caption" tone="muted">
          {t('reports.daybook.totals.rows', { count: book.count })}
        </UbText>
        {days.map((day) => {
          const rows = book.rows.filter((r) => r.date === day);
          return (
            <View key={day} style={styles.day}>
              <UbText variant="sectionHead">{shortDate(day, today)}</UbText>
              <View>
                {rows.map((r, i) => {
                  const a = rowAmount(r);
                  return (
                    <UbListRow
                      key={r.id}
                      testID="day-book-row"
                      title={rowWhat(r, t)}
                      sub={[rowWhich(r, t), r.time?.slice(0, 5)].filter(Boolean).join(' · ')}
                      amount={a.value ? `${a.direction === 'in' ? '+ ' : a.direction === 'out' ? '− ' : ''}${formatInr(a.value)}` : undefined}
                      amountWord={t(a.id)}
                      amountWordMuted
                      tone={r.void ? 'muted' : a.direction === 'in' ? 'get' : a.direction === 'out' ? 'give' : 'ink'}
                      trailing={r.void ? <UbBadge label={t('reports.daybook.void')} tone="muted" /> : undefined}
                      first={i === 0}
                      last={i === rows.length - 1}
                    />
                  );
                })}
              </View>
            </View>
          );
        })}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-day-book" kind="pushed" title={t('reports.daybook.title')} endIcon={exportIcon} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'day-book-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={!!book && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbChips<ExpensePreset> testID="day-book-period" chips={PRESETS.map((p) => ({ value: p, label: t(`expenses.period.${p}`) }))} selected={preset} onSelect={setPreset} />
        <UbChips<TypeFilter | ''>
          testID="day-book-type"
          chips={[{ value: '', label: t('payments.tab.all') }, ...TYPE_FILTERS.map((g) => ({ value: g, label: t(`reports.daybook.filter.${g}`) }))]}
          // One type at a time: the phone's chips choose one (dev's filter sends a list, and one is a list).
          selected={types[0] ?? ''}
          onSelect={(g) => setTypes(g === '' ? [] : [g])}
        />
        <UbToggleRow testID="day-book-void" label={t('reports.daybook.filter.void')} value={includeVoid} onChange={setIncludeVoid} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  day: { gap: 8 },
});
