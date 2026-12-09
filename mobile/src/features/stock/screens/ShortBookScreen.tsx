import { useCallback, useEffect, useState } from 'react';
import {
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { searchItems } from '../../sales/api/salesService';
import type { SellItem } from '../../sales/types';
import { qtyText } from '../../sales/view-model/billDisplay';
import {
  addToShortBook,
  createPurchaseOrder,
  getShortBook,
  markShortBookOrdered,
  type ShortBook,
  type ShortBookRow,
} from '../api/shortBookService';

type Made = { name: string; rows: ShortBookRow[] };

/**
 * Short book, dev's `/stock/short-book` for a business with `batches`
 * (medical): medicines asked for at the counter, added by hand, or below
 * their reorder level, with the counts on top and a filter by distributor.
 * Make purchase orders makes one draft order per distributor (a medicine with
 * no distributor stays in the book) and offers each list on WhatsApp.
 */
export function ShortBookScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const { can } = usePermissions();
  const canWrite =
    useAppSelector(
      s =>
        s.auth.session?.tenants.find(
          x => x.id === s.auth.session?.activeTenantId,
        )?.role,
    ) !== 'accountant';
  const [book, setBook] = useState<ShortBook | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [q, setQ] = useState('');
  const [distributor, setDistributor] = useState('');
  const [sheet, setSheet] = useState<'add' | 'made' | null>(null);
  const [find, setFind] = useState('');
  const [items, setItems] = useState<SellItem[]>([]);
  const [made, setMade] = useState<Made[]>([]);
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => setNonce(n => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getShortBook(c.signal).then(
      b => {
        setBook(b);
        setFailed(false);
      },
      () => !c.signal.aborted && setFailed(true),
    );
    return () => c.abort();
  }, [nonce]);
  useEffect(() => {
    if (book) markReady('short-book');
  }, [book]);
  useEffect(() => {
    if (sheet !== 'add') return;
    const c = new AbortController();
    const timer = setTimeout(
      () => searchItems(find.trim(), c.signal).then(setItems, () => undefined),
      250,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [find, sheet]);

  const say = (message: string) => dispatch(snackbarShown({ message }));
  const fail = (thrown: unknown) => {
    const e = toApiError(thrown);
    say(
      e.status === 0
        ? t('common.network.offline')
        : e.message || t('app.common.errorBody'),
    );
  };
  const all = book?.rows ?? [];
  const distributors = [
    ...new Map(
      all
        .filter(r => r.supplier)
        .map(r => [r.supplier?.id ?? '', r.supplier?.name ?? '']),
    ).entries(),
  ];
  const rows = all.filter(
    r =>
      (!distributor || r.supplier?.id === distributor) &&
      (!q.trim() ||
        r.item.name.toLowerCase().includes(q.trim().toLowerCase()) ||
        (r.item.salt ?? '').toLowerCase().includes(q.trim().toLowerCase())),
  );
  const why = (r: ShortBookRow) =>
    r.reason === 'asked'
      ? t('stock.shortBook.why.asked', { count: r.askedCount })
      : t(`stock.shortBook.why.${r.reason}`);

  const makeOrders = async () => {
    const groups = new Map<string, Made>();
    for (const r of rows) {
      if (!r.supplier) continue;
      const g = groups.get(r.supplier.id) ?? {
        name: r.supplier.name,
        rows: [],
      };
      g.rows.push(r);
      groups.set(r.supplier.id, g);
    }
    if (!groups.size) return say(t('stock.shortBook.noneToOrder'));
    setBusy(true);
    const done: Made[] = [];
    try {
      for (const [partyId, g] of groups) {
        await createPurchaseOrder(
          partyId,
          g.rows.map(r => ({
            item_id: r.item.id,
            qty: r.qty ?? '1',
            ...(r.lastRate ? { unit_cost: r.lastRate } : {}),
          })),
        );
        await markShortBookOrdered(g.rows.map(r => r.item.id));
        done.push(g);
      }
    } catch (thrown) {
      fail(thrown);
    } finally {
      setBusy(false);
      setMade(done);
      if (done.length) setSheet('made');
      reload();
    }
  };
  const listText = (g: Made) =>
    [
      t('stock.shortBook.message', { name: g.name }),
      ...g.rows.map(r => `${r.item.name} × ${qtyText(r.qty ?? '1')}`),
    ].join('\n');

  const body = (() => {
    if (!book && failed)
      return (
        <UbEmptyState
          testID="short-book-error"
          icon="wifi"
          tone="give"
          alert
          title={t('stock.shortBook.error')}
          description=""
          action={
            <UbButton testID="short-book-retry" fullWidth onPress={reload}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!book)
      return <UbSkeleton count={4} label={t('stock.shortBook.loading')} />;
    if (!rows.length)
      return q.trim() || distributor ? (
        <UbEmptyState
          testID="short-book-no-match"
          icon="search"
          title={t('stock.shortBook.noMatch')}
          description=""
        />
      ) : (
        <UbEmptyState
          testID="short-book-empty"
          icon="box"
          title={t('stock.shortBook.empty.title')}
          description={t('stock.shortBook.empty.body')}
        />
      );
    return (
      <View>
        {rows.map((r, i) => (
          <UbListRow
            key={r.item.id}
            testID="short-book-row"
            title={r.item.name}
            sub={[
              why(r),
              r.onHand !== null
                ? `${qtyText(r.onHand)} ${r.item.unitCode}`
                : null,
              r.supplier?.name ?? t('stock.shortBook.noDistributor'),
              r.lastRate ? rupees(r.lastRate) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
            trailing={
              <UbBadge
                tone={r.reason === 'asked' ? 'warn' : 'muted'}
                label={`${qtyText(r.qty ?? '1')} ${r.item.unitCode}`}
              />
            }
            first={i === 0}
            last={i === rows.length - 1}
          />
        ))}
      </View>
    );
  })();

  return (
    <UbScreen
      testID="screen-short-book"
      kind="pushed"
      title={t('stock.shortBook.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'short-book-back',
      }}
      footer={
        canWrite ? (
          <View
            style={[
              styles.foot,
              styles.pair,
              {
                backgroundColor: colours.surface,
                borderTopColor: colours.line,
              },
            ]}
          >
            {can('purchases.bill.write') ? (
              <UbButton
                testID="short-book-add"
                variant="outline"
                style={styles.grow}
                onPress={() => {
                  setFind('');
                  setSheet('add');
                }}
              >
                {t('stock.shortBook.add')}
              </UbButton>
            ) : null}
            <UbButton
              testID="short-book-make"
              style={styles.grow}
              busy={busy}
              disabled={!rows.length}
              onPress={() => void makeOrders()}
            >
              {t('stock.shortBook.makeOrders')}
            </UbButton>
          </View>
        ) : undefined
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={reload}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbText variant="body" tone="ink2">
          {t('stock.shortBook.subtitle')}
        </UbText>
        {book ? (
          <UbText testID="short-book-counts" variant="rowTitle">
            {[
              t('stock.shortBook.count.items', { n: book.counts.items }),
              t('stock.shortBook.count.distributors', {
                n: book.counts.distributors,
              }),
              t('stock.shortBook.count.askedToday', {
                n: book.counts.askedToday,
              }),
            ].join(' · ')}
          </UbText>
        ) : null}
        <UbSearchInput
          testID="short-book-search"
          value={q}
          onChange={setQ}
          placeholder={t('stock.shortBook.search')}
          clearLabel={t('moneybook.common.close')}
        />
        {distributors.length > 1 ? (
          <UbChips<string>
            testID="short-book-distributor"
            selected={distributor}
            onSelect={setDistributor}
            chips={[
              { value: '', label: t('stock.shortBook.allDistributors') },
              ...distributors.map(([id, name]) => ({ value: id, label: name })),
            ]}
          />
        ) : null}
        {body}
        <UbText variant="caption" tone="muted">
          {t('stock.shortBook.note')}
        </UbText>
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={
          sheet === 'made'
            ? t('stock.shortBook.madeTitle', { count: made.length })
            : t('stock.shortBook.addTitle')
        }
        closeLabel={t('moneybook.common.close')}
      >
        {sheet === 'add' ? (
          <>
            <UbSearchInput
              testID="short-book-find"
              value={find}
              onChange={setFind}
              placeholder={t('stock.shortBook.search')}
              clearLabel={t('moneybook.common.close')}
            />
            {items.map(it => (
              <UbSheetOption
                key={it.id}
                testID={`short-book-item-${it.id}`}
                label={it.name}
                selected={false}
                onPress={() => {
                  setSheet(null);
                  void addToShortBook(it.id, 'manual').then(reload, fail);
                }}
              />
            ))}
          </>
        ) : sheet === 'made' ? (
          <View style={styles.pad}>
            <UbText variant="body" tone="ink2">
              {t('stock.shortBook.madeBody')}
            </UbText>
            {made.map(g => (
              <View key={g.name} style={styles.pair}>
                <UbText
                  testID="short-book-made-row"
                  variant="body"
                  style={styles.grow}
                >
                  {t('stock.shortBook.madeRow', {
                    name: g.name,
                    count: g.rows.length,
                  })}
                </UbText>
                <UbButton
                  variant="outline"
                  onPress={() =>
                    void Linking.openURL(
                      `https://wa.me/?text=${encodeURIComponent(listText(g))}`,
                    )
                  }
                >
                  {t('stock.shortBook.whatsapp')}
                </UbButton>
              </View>
            ))}
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  pad: { padding: 16, gap: 12 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
