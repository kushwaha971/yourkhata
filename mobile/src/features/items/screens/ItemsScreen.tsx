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
  UbScreen,
  UbSearchInput,
  UbSkeleton,
  UbTiles,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { useGreeting } from '../../businesses/components/useGreeting';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND } from '../../../theme';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { BusinessTabs } from '../../business/components/BusinessTabs';
import { useBusinessNav } from '../../business/navigation';
import { fetchItems, itemQueryChanged, selectItems } from '../redux/itemsSlice';
import type { ItemRow, StockTab } from '../types';
import { qtyText, stockBadge } from '../view-model/itemDisplay';
import { useListExport } from '../../exports/useListExport';
import { ITEM_PATHS, itemListParams } from '../api/itemService';

const TABS: readonly StockTab[] = ['all', 'in', 'low', 'out'];

/**
 * Items, the web's `/items` (INV-02) on a phone: Items / Stock value over the
 * whole list (the server's `meta.totals`), the same search, the same stock
 * tabs with the server's counts ("Low · 3"), and each item with its price,
 * what is on hand and the web's stock badge. A row opens the item.
 */
export function ItemsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const nav = useBusinessNav();
  const { query, rows, page, listStatus, stale } = useAppSelector(selectItems);
  const [search, setSearch] = useState(query.q);
  const inFlight = useRef<{ abort: () => void } | null>(null);

  const load = useCallback(
    (n = 1) => {
      if (n === 1) inFlight.current?.abort();
      const request = dispatch(fetchItems({ page: n }));
      if (n === 1) inFlight.current = request;
      request.then(result => {
        if (fetchItems.rejected.match(result) && result.payload && page)
          dispatch(
            snackbarShown({
              message: t(
                result.payload.status === 0
                  ? 'common.network.offline'
                  : 'items.list.error.body',
              ),
            }),
          );
      });
    },
    [dispatch, page, t],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.trim() !== query.q)
        dispatch(itemQueryChanged({ q: search.trim() }));
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query.q, dispatch]);
  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);
  useEffect(() => {
    if (stale) load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stale]);
  useEffect(() => () => inFlight.current?.abort(), []);
  useEffect(() => {
    if (page) markReady('items');
  }, [page]);

  const hasMore = !!page && page.page < page.totalPages;
  const loading = listStatus === 'loading';
  const { can } = usePermissions();
  const canAdd = can('inventory.item.write');
  const add = useCallback(() => nav.push({ name: 'itemForm' }), [nav]);
  const renderItem = useCallback<ListRenderItem<ItemRow>>(
    ({ item, index }) => {
      const badge = item.trackStock
        ? stockBadge(item.stockStatus, item.onHand)
        : null;
      const sub =
        item.trackStock && item.onHand !== null
          ? `${t('items.list.col.onHand')} ${qtyText(item.onHand)} ${
              item.unitCode
            }`
          : t('items.detail.notTracked');
      return (
        <UbListRow
          testID="item-row"
          title={item.name}
          sub={sub}
          icon={item.itemType === 'service' ? 'wrench' : 'box'}
          tone="teal"
          amount={formatInr(item.sellingPrice)}
          amountBadge={
            badge ? (
              <UbBadge label={t(badge.key, badge.vars)} tone={badge.tone} />
            ) : undefined
          }
          first={index === 0}
          last={index === rows.length - 1}
          onPress={() => nav.push({ name: 'item', id: item.id })}
          accessibilityLabel={t('items.list.open', { name: item.name })}
        />
      );
    },
    [t, rows.length, nav],
  );

  const counts = page?.counts;
  const filtered = query.q !== '' || query.tab !== 'all';
  const header = (
    <View style={styles.header}>
      {page ? (
        <UbTiles
          testID="items-totals"
          tiles={[
            {
              label: t('items.list.stat.items'),
              value: String(page.totals.items),
              tone: 'teal',
            },
            page.totals.stockValue !== null
              ? {
                  label: t('items.list.stat.value'),
                  value: rupees(page.totals.stockValue),
                  tone: 'get',
                  sub: t('items.list.stat.valueHint'),
                }
              : {
                  label: t('items.list.stat.lowOut'),
                  value: String((counts?.low ?? 0) + (counts?.out ?? 0)),
                  tone: 'warn',
                },
          ]}
        />
      ) : null}
      <UbSearchInput
        testID="items-search"
        value={search}
        onChange={setSearch}
        placeholder={t('items.list.searchPlaceholder')}
        clearLabel={t('moneybook.common.close')}
      />
      <UbChips<StockTab>
        testID="items-tabs"
        chips={TABS.map(tab => ({
          value: tab,
          label: counts
            ? t('items.list.tab.withCount', {
                label: t(`items.list.tab.${tab}`),
                count: counts[tab],
              })
            : t(`items.list.tab.${tab}`),
        }))}
        selected={query.tab}
        onSelect={tab => dispatch(itemQueryChanged({ tab }))}
      />
    </View>
  );

  const empty = (() => {
    if (listStatus === 'failed' && !page)
      return (
        <UbEmptyState
          testID="items-error"
          icon="wifi"
          tone="give"
          alert
          title={t('items.list.error.title')}
          description={t('items.list.error.body')}
          action={
            <UbButton testID="items-retry" fullWidth onPress={() => load(1)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page) return <UbSkeleton count={6} label={t('items.list.loading')} />;
    if (filtered)
      return (
        <UbEmptyState
          testID="items-nomatch"
          icon="box"
          tone="muted"
          title={t('items.list.filtered.title')}
          description={t('items.list.filtered.body')}
        />
      );
    return (
      <UbEmptyState
        testID="items-empty"
        icon="box"
        title={t('items.list.empty.title')}
        description={t('items.list.empty.body')}
        action={
          canAdd ? (
            <UbButton testID="items-add-first" fullWidth onPress={add}>
              {t('items.list.add')}
            </UbButton>
          ) : undefined
        }
      />
    );
  })();

  const exportIcon = useListExport(ITEM_PATHS.LIST, itemListParams({ ...query, page: 1 }), { permission: 'reports.export', empty: listStatus === 'loaded' && !rows.length });
  // Every tab's top row: the person's avatar (profile) and the bell, as on Home (owner, 8 Dec).
  const { greeting } = useGreeting({
    title: '',
    onProfile: () => nav.push({ name: 'myProfile' }),
    onBell: () => nav.push({ name: 'notifications' }),
  });
  return (
    <UbScreen
      testID="screen-items"
      title={t('items.list.title')}
      account={greeting && { ...greeting, icons: [{ icon: 'apps', label: t('items.list.masters'), onPress: () => nav.push({ name: 'masters' }), testID: 'items-masters' }, ...(exportIcon ? [exportIcon] : [])] }}
      footer={<BusinessTabs />}
      overlay={
        canAdd && rows.length ? (
          <UbFab
            testID="items-add"
            label={t('items.list.add')}
            aboveTabs
            onPress={add}
          />
        ) : null
      }
    >
      <FlatList
        overScrollMode="never"
        testID="items-list"
        data={rows}
        keyExtractor={i => i.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        onEndReached={() => {
          if (hasMore && !loading && page) load(page.page + 1);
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
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl
            refreshing={!!page && loading}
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
