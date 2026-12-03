import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbEmptyState,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { useDebounce } from '../../../hooks/useDebounce';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { space, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { Figure, Figures, PersonRow } from '../components/MoneyBookParts';
import { refreshStarted, selectMoneyBook, setQuery } from '../redux/moneybookSlice';
import { fetchPeople } from '../redux/moneybookThunks';
import type { BalanceFilter, PeopleSort, Person } from '../types';
import { rupees } from '../view-model/moneybookDisplay';
import { markReady } from '../../../utils/perf';

const BALANCES: readonly BalanceFilter[] = ['all', 'get', 'give', 'settled'];
const SORTS: readonly PeopleSort[] = ['last_entry', 'name', 'amount'];
/** The web's page size, so "Show more" asks the server for the same pages. */
export const PEOPLE_PAGE = 25;
const SEARCH_DEBOUNCE_MS = 250;

/**
 * I1 · People — the Money Book's list, the web's `PeoplePageContent` on a
 * phone: To get and To give, one search with Filters in its trailing slot,
 * then everyone the owner keeps money with. The words, figures and rules are
 * the web's; the behaviour is a phone's (owner, 24 Nov 2026: "proper mobile",
 * not the web copied) — pull to refresh, the next page as you scroll, filters
 * in a bottom sheet.
 *
 * NOT here yet, deliberately: the person page a row opens, and Add person.
 * A row that opens nothing, or a "+" that does nothing, teaches a merchant
 * the app is broken rather than unfinished (CLAUDE.md) — so the rows are not
 * buttons and there is no FAB until those screens land, next.
 */
export function PeopleScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const book = useAppSelector(selectMoneyBook);
  // Fixed for the life of the screen: rows must not re-label themselves at midnight mid-scroll.
  const today = useMemo(() => todayIst(), []);
  const [search, setSearch] = useState(book.query.q);
  const q = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const { balance, sort } = book.query;
  const inFlight = useRef<{ abort: () => void } | null>(null);

  // A ref, not a dependency: `load` changing when the first page lands would re-run the fetch effect.
  const shown = useRef(false);
  shown.current = !!book.people;
  const load = useCallback(
    (page = 1) => {
      // A newer query supersedes the older one, which is aborted rather than raced.
      if (page === 1) inFlight.current?.abort();
      const request = dispatch(fetchPeople({ q, balance, sort, page, pageSize: PEOPLE_PAGE }));
      if (page === 1) inFlight.current = request;
      // With the book already on screen a failure must not be silent, and must
      // not blank the list either: say so once, keep what is there.
      request.then((result) => {
        if (shown.current && fetchPeople.rejected.match(result) && result.payload) {
          const offline = result.payload.status === 0;
          dispatch(snackbarShown({ message: t(offline ? 'common.network.offline' : 'moneybook.people.error') }));
        }
      });
      return request;
    },
    [dispatch, q, balance, sort, t]
  );

  useEffect(() => {
    dispatch(setQuery({ q }));
    load(1);
  }, [dispatch, load, q]);
  useEffect(() => () => inFlight.current?.abort(), []);

  const refresh = useCallback(() => {
    dispatch(refreshStarted());
    load(1);
  }, [dispatch, load]);

  const people = book.people;
  const rows = people?.rows ?? [];
  const totals = people?.totals;
  const firstLoad = !people && book.peopleStatus !== 'failed';
  const emptyBook = !!people && people.total === 0 && !q && balance === 'all';
  const noMatch = !!people && people.total === 0 && !emptyBook;

  useEffect(() => {
    if (people) markReady('moneybook');
  }, [people]);
  const hasMore = !!people && rows.length < people.total;

  const loading = book.peopleStatus === 'loading';
  const loadMore = useCallback(() => {
    if (hasMore && !loading) load((people?.page ?? 1) + 1);
  }, [hasMore, loading, load, people?.page]);

  const renderItem = useCallback<ListRenderItem<Person>>(
    ({ item, index }) => (
      <PersonRow person={item} today={today} t={t} first={index === 0} last={index === rows.length - 1} />
    ),
    [today, t, rows.length]
  );

  const header = (
    <View style={styles.header}>
      {totals && (
        <Figures>
          <Figure
            label={t('moneybook.side.get')}
            value={rupees(totals.toGet)}
            caption={t('moneybook.people.count', { count: totals.peopleToGet })}
            side="get"
          />
          <Figure
            label={t('moneybook.side.give')}
            value={rupees(totals.toGive)}
            caption={t('moneybook.people.count', { count: totals.peopleToGive })}
            side="give"
          />
        </Figures>
      )}
      {!emptyBook && (
        <UbSearchInput
          testID="moneybook-search"
          value={search}
          onChange={setSearch}
          placeholder={t('moneybook.people.search')}
          clearLabel={t('moneybook.common.close')}
          trailing={
            <Pressable
              testID="moneybook-filters"
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => setFiltersOpen(true)}
            >
              <UbText variant="button" tone="accent" style={styles.underline}>
                {t('moneybook.people.filters')}
              </UbText>
            </Pressable>
          }
        />
      )}
    </View>
  );

  const empty = (() => {
    if (book.peopleStatus === 'failed' && !people)
      return (
        <UbEmptyState
          variant="error"
          title={t('moneybook.people.error')}
          action={
            <UbButton testID="moneybook-retry" onPress={() => load(1)}>
              {t('moneybook.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (firstLoad) return <UbSkeleton count={6} label={t('moneybook.common.loading')} />;
    if (emptyBook)
      return (
        <UbEmptyState
          variant="firstUse"
          title={t('moneybook.people.empty.title')}
          description={t('moneybook.people.empty.body')}
        />
      );
    if (noMatch)
      return (
        <UbEmptyState
          variant="filtered"
          title={t('moneybook.people.noMatch.title')}
          description={q ? t('moneybook.people.noMatch.body', { name: q }) : undefined}
        />
      );
    return undefined;
  })();

  return (
    <UbScreen testID="screen-moneybook" title={t('moneybook.people.title')}>
      <FlatList
        testID="moneybook-list"
        data={rows}
        keyExtractor={(person) => person.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        // Native, not the web's "Show more": the next page loads as the list nears its end.
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          hasMore ? <ActivityIndicator testID="moneybook-loading-more" style={styles.more} color={colours.primary500} /> : undefined
        }
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl refreshing={book.refreshing} onRefresh={refresh} tintColor={colours.primary500} colors={[colours.primary500]} />
        }
        initialNumToRender={12}
        windowSize={7}
        removeClippedSubviews
      />
      <UbActionSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t('moneybook.people.filters')}
        closeLabel={t('moneybook.common.close')}
      >
        <UbText variant="label" tone="tertiary" style={styles.sheetLabel}>
          {t('moneybook.people.show.label')}
        </UbText>
        {BALANCES.map((value) => (
          <UbSheetOption
            key={value}
            label={t(`moneybook.people.show.${value}`)}
            selected={balance === value}
            onPress={() => dispatch(setQuery({ balance: value }))}
          />
        ))}
        <UbText variant="label" tone="tertiary" style={styles.sheetLabel}>
          {t('moneybook.people.sort.label')}
        </UbText>
        {SORTS.map((value) => (
          <UbSheetOption
            key={value}
            label={t(`moneybook.people.sort.${value}`)}
            selected={sort === value}
            onPress={() => dispatch(setQuery({ sort: value }))}
          />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space[4], paddingBottom: space[8] },
  header: { gap: space[3], paddingBottom: space[3] },
  underline: { textDecorationLine: 'underline' },
  more: { marginVertical: space[4] },
  sheetLabel: { paddingHorizontal: space[4], paddingTop: space[3] },
});
