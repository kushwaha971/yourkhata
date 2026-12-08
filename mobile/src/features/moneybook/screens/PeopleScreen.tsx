import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, View, type ListRenderItem } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbEmptyState,
  UbFab,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbSkeleton,
  UbText,
  UbTiles,
  type UbChip,
} from '../../../design-system';
import { useDebounce } from '../../../hooks/useDebounce';
import { useGreeting } from '../../businesses/components/useGreeting';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { MoneyBookTabs } from '../components/MoneyBookTabs';
import { PersonRow } from '../components/MoneyBookParts';
import { useRemind } from '../hooks/useRemind';
import { useMoneyBookNav } from '../navigation';
import { refreshStarted, selectMoneyBook, setQuery } from '../redux/moneybookSlice';
import { fetchPeople } from '../redux/moneybookThunks';
import { listPeople } from '../api/moneybookService';
import type { BalanceFilter, PeopleSort, PeopleTotals, Person } from '../types';
import { rupees } from '../view-model/moneybookDisplay';

const SORTS: readonly PeopleSort[] = ['last_entry', 'name', 'amount'];
export const PEOPLE_PAGE = 25;
const SEARCH_DEBOUNCE_MS = 250;

/**
 * Money Book · People, as the canvas draws it: the 26 pt title with Sort,
 * To get / To give tiles, search, the balance chips, the people as one white
 * card of rows, the floating Add person, and the five Money Book tabs.
 *
 * The chips' counts come from the whole book, not the filtered set: counting
 * the filtered set made a chip disappear the moment it was pressed (the web
 * learned that on PTY-06).
 */
export function PeopleScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useMoneyBookNav();
  const colours = useColours();
  const book = useAppSelector(selectMoneyBook);
  const today = useMemo(() => todayIst(), []);
  const [search, setSearch] = useState(book.query.q);
  const q = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const [sortOpen, setSortOpen] = useState(false);
  const { balance, sort } = book.query;
  const inFlight = useRef<{ abort: () => void } | null>(null);
  const [bookTotals, setBookTotals] = useState<PeopleTotals | null>(null);

  const shown = useRef(false);
  shown.current = !!book.people;
  const load = useCallback(
    (page = 1) => {
      if (page === 1) inFlight.current?.abort();
      const request = dispatch(fetchPeople({ q, balance, sort, page, pageSize: PEOPLE_PAGE }));
      if (page === 1) inFlight.current = request;
      // The tiles are the whole book's. A filtered list's totals are not, so a
      // filtered refetch (an entry saved behind a chip) reads the book's too;
      // without it the tiles kept the figure from before the entry (monkey).
      if (page === 1 && (balance !== 'all' || q))
        listPeople({ q: '', balance: 'all', sort, page: 1, pageSize: 1 }).then((p) => setBookTotals(p.totals), () => undefined);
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
  // A save elsewhere (a new person, an entry) marks the list stale; refetch in place.
  useEffect(() => {
    if (book.peopleStale) load(1);
  }, [book.peopleStale, load]);
  useEffect(() => () => inFlight.current?.abort(), []);

  const refresh = useCallback(() => {
    dispatch(refreshStarted());
    load(1);
  }, [dispatch, load]);

  const people = book.people;
  useEffect(() => {
    if (people && balance === 'all' && !q) setBookTotals(people.totals);
  }, [people, balance, q]);
  const rows = people?.rows ?? [];
  const totals = bookTotals ?? people?.totals;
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

  const open = useCallback((id: string) => nav.push({ name: 'person', id }), [nav]);
  const { remind } = useRemind();
  const remindPerson = useCallback((p: Person) => void remind(p), [remind]);
  const gotFrom = useCallback((id: string) => nav.push({ name: 'entry', personId: id, kind: 'got' }), [nav]);
  const renderItem = useCallback<ListRenderItem<Person>>(
    ({ item, index }) => (
      <PersonRow person={item} today={today} t={t} first={index === 0} last={index === rows.length - 1} onOpen={open} onRemind={remindPerson} onGot={gotFrom} />
    ),
    [today, t, rows.length, open, remindPerson, gotFrom]
  );

  // On = anything other than the whole book in its usual order.
  const filterCount = (balance !== 'all' ? 1 : 0) + (sort !== 'last_entry' ? 1 : 0);
  const chips = useMemo<readonly UbChip<BalanceFilter>[]>(
    () => [
      { value: 'all', label: t('app.mb.chip.all', { count: totals?.people ?? 0 }) },
      { value: 'get', label: t('app.mb.chip.get', { count: totals?.peopleToGet ?? 0 }) },
      { value: 'give', label: t('app.mb.chip.give', { count: totals?.peopleToGive ?? 0 }) },
      { value: 'settled', label: t('app.mb.chip.settled') },
    ],
    [t, totals]
  );

  // The tiles, search and chips scroll away with the list (only the title and
  // Sort stay): fixed, they took most of a 720x1280 phone and left two rows.
  const header =
    emptyBook || (!totals && firstLoad) ? null : (
      <View style={[styles.listHeader, { backgroundColor: colours.surface, borderBottomColor: colours.line }]}>
        {totals ? (
          <UbTiles
            testID="moneybook-totals"
            tiles={[
              { label: t('moneybook.side.get'), value: rupees(totals.toGet), tone: 'get', sub: t('app.mb.fromPeople', { count: totals.peopleToGet }) },
              { label: t('moneybook.side.give'), value: rupees(totals.toGive), tone: 'give', sub: t('app.mb.toPeople', { count: totals.peopleToGive }) },
            ]}
          />
        ) : null}
        {/* Components v2 (item 3): one search pill; Filter opens the sheet that holds what the chips row and Sort held. */}
        <UbSearchInput
          testID="moneybook-search"
          value={search}
          onChange={setSearch}
          placeholder={t('moneybook.people.search')}
          clearLabel={t('moneybook.common.close')}
          filter={{ label: t('app.mb.filter'), count: filterCount, onPress: () => setSortOpen(true), testID: 'moneybook-filter' }}
        />
      </View>
    );

  const addPerson = (name0?: string) => nav.push({ name: 'addPerson', name0 });

  const empty = (() => {
    if (book.peopleStatus === 'failed' && !people)
      return (
        <UbEmptyState
          icon="wifi"
          tone="give"
          alert
          title={t('app.common.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="moneybook-retry" fullWidth onPress={() => load(1)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (firstLoad) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    if (emptyBook)
      return (
        <UbEmptyState
          testID="empty-firstUse"
          icon="book"
          title={t('moneybook.people.empty.title')}
          description={t('moneybook.people.empty.body')}
          action={
            <UbButton testID="moneybook-add-first" fullWidth onPress={() => addPerson()}>
              {t('app.mb.addPerson')}
            </UbButton>
          }
        />
      );
    if (noMatch)
      return q ? (
        <UbEmptyState
          testID="empty-filtered"
          icon="users"
          tone="muted"
          title={t('app.mb.noMatch.title', { name: q })}
          description={t('app.mb.noMatch.body')}
          action={
            <UbButton fullWidth onPress={() => addPerson(q)}>
              {t('app.mb.add', { name: q })}
            </UbButton>
          }
        />
      ) : (
        <UbEmptyState testID="empty-filtered" icon="users" tone="muted" title={t('app.mb.noMatch.filtered')} description={t('app.mb.noMatch.filteredBody')} />
      );
    return undefined;
  })();

  // The personal book keeps no server notifications, so no bell: a bell that never rings is a dead button.
  const { greeting, sheet } = useGreeting({ title: t('app.mb.title'), onProfile: () => nav.push({ name: 'profile' }) });

  return (
    <UbScreen
      testID="screen-moneybook"
      greeting={greeting}
      seamless={!!header}
      footer={<MoneyBookTabs />}
      overlay={emptyBook || firstLoad ? null : <UbFab testID="moneybook-add" label={t('app.mb.addPerson')} aboveTabs onPress={() => addPerson()} />}
    >
      <FlatList
        // Android's over-scroll bounce could be left unfinished by a fast fling
        // and a pull, and the list then took every tap as "stop scrolling" until
        // the next swipe: rows and chips did not respond (journey, emulator).
        overScrollMode="never"
        testID="moneybook-list"
        data={rows}
        keyExtractor={(person) => person.id}
        renderItem={renderItem}
        ListHeaderComponent={header ?? undefined}
        ListEmptyComponent={empty}
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={hasMore ? <ActivityIndicator testID="moneybook-loading-more" style={styles.more} color={BRAND.teal} /> : <View style={styles.fabRoom} />}
        contentContainerStyle={[styles.content, !rows.length && styles.fill]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={<RefreshControl refreshing={book.refreshing} onRefresh={refresh} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
        initialNumToRender={12}
        windowSize={7}
        // Not `removeClippedSubviews`: with the sideways chips in the list's header, the
        // journey left the rows deaf to taps until the screen was rebuilt (emulator).
      />
      <UbActionSheet open={sortOpen} onClose={() => setSortOpen(false)} title={t('app.mb.filter')} closeLabel={t('moneybook.common.close')}>
        <UbText variant="fieldLabel" tone="ink2" style={styles.sheetHead}>
          {t('app.mb.show')}
        </UbText>
        {chips.map((chip) => (
          <UbSheetOption
            key={chip.value}
            testID={`moneybook-filters-${chip.value}`}
            label={chip.label}
            selected={balance === chip.value}
            onPress={() => {
              dispatch(setQuery({ balance: chip.value }));
              setSortOpen(false);
            }}
          />
        ))}
        <UbText variant="fieldLabel" tone="ink2" style={styles.sheetHead}>
          {t('app.mb.sortBy')}
        </UbText>
        {SORTS.map((value) => (
          <UbSheetOption
            key={value}
            testID={`sort-${value}`}
            label={t(`app.mb.sort.${value}`)}
            selected={sort === value}
            onPress={() => {
              dispatch(setQuery({ sort: value }));
              setSortOpen(false);
            }}
          />
        ))}
      </UbActionSheet>
      {sheet}
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 16 },
  // Bleeds to the screen's edges so it reads as the rest of the white header.
  listHeader: { marginHorizontal: -16, marginBottom: 12, paddingHorizontal: 16, paddingBottom: 12, gap: 12, borderBottomWidth: 1 },
  fill: { flexGrow: 1 },
  more: { marginVertical: 16 },
  sheetHead: { marginTop: 6, marginHorizontal: 8 },
  // Room under the last row so the floating button never covers it.
  fabRoom: { height: 88 },
});
