import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
  type ListRenderItem,
} from 'react-native';

import {
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbFab,
  UbListRow,
  UbPillTabs,
  UbScreen,
  UbSearchInput,
  UbSkeleton,
  UbTiles,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import {
  expenseOpened,
  expenseQueryChanged,
  fetchExpenses,
  selectExpenses,
} from '../redux/expensesSlice';
import type { Expense, ExpensePreset, ExpenseTab } from '../types';
import { modeKey, resolvePreset } from '../view-model/expenseDisplay';
import { useListExport } from '../../exports/useListExport';
import { EXPENSE_PATHS, expenseListParams } from '../api/expenseService';

const PRESETS: readonly ExpensePreset[] = [
  'today',
  'thisWeek',
  'thisMonth',
  'lastMonth',
  'thisFy',
];

/**
 * Expenses, the web's `/expenses` (EXP-01/02) on a phone: the period chips
 * (This month by default), All / Unpaid / Void, the same search, the server's
 * total for the period with its top category, and each expense. Add expense
 * opens the form; a row opens the expense, where it can be voided.
 */
export function ExpensesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { query, rows, page, listStatus, stale } =
    useAppSelector(selectExpenses);
  const [search, setSearch] = useState(query.search);
  const inFlight = useRef<{ abort: () => void } | null>(null);
  const today = todayIst();
  const exportIcon = useListExport(EXPENSE_PATHS.LIST, expenseListParams({ ...resolvePreset(query.preset, today), tab: query.tab, search: query.search, page: 1 }), { permission: 'reports.export', empty: listStatus === 'loaded' && !rows.length });

  const load = useCallback(
    (n = 1) => {
      if (n === 1) inFlight.current?.abort();
      const request = dispatch(fetchExpenses({ page: n }));
      if (n === 1) inFlight.current = request;
    },
    [dispatch],
  );
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() !== query.search)
        dispatch(expenseQueryChanged({ search: search.trim() }));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query.search, dispatch]);
  useEffect(() => {
    load(1);
  }, [query, load]);
  useEffect(() => {
    if (stale) load(1);
  }, [stale, load]);
  useEffect(() => () => inFlight.current?.abort(), []);
  useEffect(() => {
    if (page) markReady('expenses');
  }, [page]);

  const hasMore = !!page && page.page * page.pageSize < page.total;
  const { can } = usePermissions();
  const canAdd = can('expenses.expense.write');
  const add = () => nav.push({ name: 'expenseForm' });
  const renderItem: ListRenderItem<Expense> = ({ item, index }) => {
    const how = item.paid ? modeKey(item.mode, item.upiApp) : null;
    const sub = [
      shortDate(item.expenseDate, today),
      item.party?.name,
      how ? t(how) : null,
    ]
      .filter(Boolean)
      .join(' · ');
    const badge =
      item.status === 'void' ? (
        <UbBadge label={t('expenses.void.badge')} tone="muted" />
      ) : !item.paid ? (
        <UbBadge label={t('expenses.status.unpaid')} tone="warn" />
      ) : undefined;
    return (
      <UbListRow
        testID="expense-row"
        title={item.note || item.category.name}
        sub={item.note ? `${item.category.name} · ${sub}` : sub}
        icon="cash"
        tone={item.status === 'void' ? 'muted' : 'give'}
        amount={rupees(item.amount)}
        amountBadge={badge}
        first={index === 0}
        last={index === rows.length - 1}
        onPress={() => {
          dispatch(expenseOpened(item));
          nav.push({ name: 'expense', id: item.id });
        }}
        accessibilityLabel={t('expenses.list.open', { name: item.number })}
      />
    );
  };

  const filtered =
    query.search !== '' || query.tab !== 'all' || query.preset !== 'thisMonth';
  const header = (
    <View style={styles.header}>
      <UbChips<ExpensePreset>
        testID="expenses-period"
        chips={PRESETS.map(p => ({
          value: p,
          label: t(`expenses.period.${p}`),
        }))}
        selected={query.preset}
        onSelect={preset => dispatch(expenseQueryChanged({ preset }))}
      />
      {page ? (
        <UbTiles
          testID="expenses-totals"
          tiles={[
            {
              label: t(
                query.tab === 'void'
                  ? 'expenses.total.cancelled'
                  : 'expenses.total.label',
              ),
              value: rupees(page.totals.amount),
              tone: 'give',
              // The web's top three, each with its figure: "Most on: Rent ₹1,500 · Tea ₹300".
              sub:
                query.tab !== 'void' && page.totals.top.length
                  ? `${t('expenses.total.top')} ${page.totals.top
                      .map(r => `${r.name} ${formatInr(r.amount)}`)
                      .join(' · ')}`
                  : undefined,
            },
          ]}
        />
      ) : null}
      <UbSearchInput
        testID="expenses-search"
        value={search}
        onChange={setSearch}
        placeholder={t('expenses.search.placeholder')}
        clearLabel={t('moneybook.common.close')}
      />
      <UbPillTabs<ExpenseTab>
        testID="expenses-tab"
        tabs={(['all', 'unpaid', 'void'] as const).map(v => ({
          value: v,
          label: t(`expenses.tab.${v}`),
        }))}
        value={query.tab}
        onChange={tab => dispatch(expenseQueryChanged({ tab }))}
      />
    </View>
  );

  const empty = (() => {
    if (listStatus === 'failed' && !page)
      return (
        <UbEmptyState
          testID="expenses-error"
          icon="wifi"
          tone="give"
          alert
          title={t('expenses.list.error.title')}
          description={t('expenses.list.error.body')}
          action={
            <UbButton testID="expenses-retry" fullWidth onPress={() => load(1)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page)
      return <UbSkeleton count={5} label={t('expenses.list.loading')} />;
    if (filtered)
      return (
        <UbEmptyState
          testID="expenses-nomatch"
          icon="cash"
          tone="muted"
          title={t('expenses.empty.filtered')}
          description={t('expenses.empty.filteredBody')}
        />
      );
    return (
      <UbEmptyState
        testID="expenses-empty"
        icon="cash"
        title={t('expenses.empty.first')}
        description={t('expenses.empty.firstBody')}
        action={
          canAdd ? (
            <UbButton testID="expenses-add-first" fullWidth onPress={add}>
              {t('expenses.add')}
            </UbButton>
          ) : undefined
        }
      />
    );
  })();

  return (
    <UbScreen
      testID="screen-expenses"
      endIcon={exportIcon}
      kind="pushed"
      title={t('expenses.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'expenses-back',
      }}
      overlay={
        canAdd && rows.length ? (
          <UbFab
            testID="expenses-add"
            label={t('expenses.add')}
            onPress={add}
          />
        ) : null
      }
    >
      <FlatList
        overScrollMode="never"
        testID="expenses-list"
        data={rows}
        keyExtractor={e => e.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        onEndReached={() => {
          if (hasMore && listStatus !== 'loading' && page) load(page.page + 1);
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          hasMore ? (
            <ActivityIndicator style={styles.more} color={BRAND.teal} />
          ) : (
            <View style={styles.fabRoom} />
          )
        }
        contentContainerStyle={[styles.content, !rows.length && styles.fill]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={!!page && listStatus === 'loading'}
            onRefresh={() => load(1)}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      />
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16, paddingTop: 4 },
  header: { gap: 12, marginBottom: 12 },
  fill: { flexGrow: 1 },
  more: { marginVertical: 16 },
  fabRoom: { height: 88 },
});
