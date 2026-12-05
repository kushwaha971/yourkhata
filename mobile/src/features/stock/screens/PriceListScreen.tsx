import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbButton,
  UbEmptyState,
  UbField,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { searchItems } from '../../sales/api/salesService';
import type { SellItem } from '../../sales/types';
import {
  deletePriceList,
  getPriceList,
  PERCENT,
  percentOk,
  ruleText,
  setPinnedRate,
  updatePriceList,
  type PinnedRate,
  type PriceList,
} from '../api/priceListService';

const MONEY = /^\d{0,10}(\.\d{0,2})?$/;
type Sheet = 'edit' | 'pin' | 'delete' | null;

/**
 * One price list, dev's `/items/price-lists/[id]`: the rule in words and
 * what it means, how many customers are on it, its pinned rates beside each
 * item's usual price, Pin a rate for an item, removing a pin, Edit the rule
 * and Delete — which tells how many customers go back to usual prices.
 */
export function PriceListScreen({
  id,
}: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [data, setData] = useState<{
    list: PriceList;
    rates: PinnedRate[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [name, setName] = useState('');
  const [pct, setPct] = useState('');
  const [find, setFind] = useState('');
  const [found, setFound] = useState<SellItem[]>([]);
  const [item, setItem] = useState<SellItem | null>(null);
  const [rate, setRate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getPriceList(id, signal)
        .then(
          d => {
            setData(d);
            setFailed(false);
          },
          () => !signal?.aborted && setFailed(true),
        )
        .finally(() => setLoading(false));
    },
    [id],
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (data) markReady('price-list');
  }, [data]);
  useEffect(() => {
    if (sheet !== 'pin' || item) return;
    const c = new AbortController();
    const timer = setTimeout(
      () => searchItems(find, c.signal).then(setFound, () => undefined),
      find ? 250 : 0,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [find, sheet, item]);

  const run = async (work: () => Promise<void>, done?: string) => {
    setBusy(true);
    try {
      await work();
      setSheet(null);
      if (done) dispatch(snackbarShown({ message: t(done) }));
      load();
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(
        e.status === 0
          ? t('common.network.offline')
          : e.message || t('app.common.errorBody'),
      );
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (!data && failed)
      return (
        <UbEmptyState
          testID="price-list-error"
          icon="wifi"
          tone="give"
          alert
          title={t('priceLists.notFound')}
        />
      );
    if (!data) return <UbSkeleton count={4} label={t('priceLists.loading')} />;
    const rule = ruleText(data.list.adjustPercent, t);
    return (
      <>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">
            {t('priceLists.ruleCard.title')}
          </UbText>
          <UbText testID="price-list-rule" variant="rowTitle">
            {rule}
          </UbText>
          <UbText variant="body" tone="ink2">
            {t('priceLists.detail.explain', { rule: rule.toLowerCase() })}
          </UbText>
          <UbText variant="caption" tone="muted">
            {t('priceLists.detail.customers', { count: data.list.partyCount })}
          </UbText>
          <UbButton
            testID="price-list-edit"
            variant="outline"
            onPress={() => {
              setName(data.list.name);
              setPct(
                Number(data.list.adjustPercent)
                  ? String(Number(data.list.adjustPercent))
                  : '',
              );
              setError(null);
              setSheet('edit');
            }}
          >
            {t('priceLists.edit')}
          </UbButton>
        </View>
        <UbText variant="sectionHead">{t('priceLists.pinnedTitle')}</UbText>
        {data.rates.length === 0 ? (
          <UbEmptyState
            testID="price-list-pinned-empty"
            icon="bill"
            tone="muted"
            title={t('priceLists.pinnedEmpty')}
            description={t('priceLists.pinnedEmpty.body')}
          />
        ) : (
          <View>
            {data.rates.map((r, i) => (
              <UbListRow
                key={r.itemId}
                testID="price-list-pinned"
                title={r.name}
                sub={t('priceLists.rate.usual', {
                  amount: formatInr(r.sellingPrice),
                })}
                amount={formatInr(r.rate)}
                accessibilityLabel={t('priceLists.unpin', { item: r.name })}
                first={i === 0}
                last={i === data.rates.length - 1}
                onPress={() =>
                  void run(() => setPinnedRate(id, r.itemId, null))
                }
              />
            ))}
          </View>
        )}
        <UbButton
          testID="price-list-pin"
          variant="outline"
          fullWidth
          onPress={() => {
            setItem(null);
            setFind('');
            setRate('');
            setError(null);
            setSheet('pin');
          }}
        >
          {t('priceLists.pin.title')}
        </UbButton>
        <UbButton
          testID="price-list-delete"
          variant="text"
          fullWidth
          onPress={() => setSheet('delete')}
        >
          {t('priceLists.delete')}
        </UbButton>
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-price-list"
      kind="pushed"
      title={data?.list.name ?? t('priceLists.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'price-list-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!data && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        {body}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={
          sheet === 'edit'
            ? t('priceLists.editRule', { name: data?.list.name ?? '' })
            : sheet === 'pin'
            ? t('priceLists.pin.title')
            : sheet === 'delete'
            ? t('priceLists.deleteTitle', { name: data?.list.name ?? '' })
            : ''
        }
        closeLabel={t('moneybook.common.close')}
      >
        {sheet === 'edit' ? (
          <View style={styles.sheet}>
            <UbField
              testID="price-list-edit-name"
              label={t('priceLists.form.name')}
              value={name}
              onChangeText={setName}
              maxLength={60}
            />
            <UbField
              testID="price-list-edit-pct"
              label={t('priceLists.form.percent')}
              hint={t('priceLists.form.percent.hint')}
              value={pct}
              onChangeText={x => PERCENT.test(x) && setPct(x)}
              keyboardType="numbers-and-punctuation"
              error={error ?? undefined}
            />
            <UbButton
              testID="price-list-edit-save"
              fullWidth
              busy={busy}
              onPress={() => {
                if (!name.trim())
                  return setError(t('priceLists.form.name.required'));
                if (!percentOk(pct))
                  return setError(t('priceLists.form.percent.format'));
                void run(async () => {
                  await updatePriceList(id, name, pct);
                });
              }}
            >
              {busy ? t('priceLists.saving') : t('priceLists.save')}
            </UbButton>
          </View>
        ) : null}
        {sheet === 'pin' ? (
          item ? (
            <View style={styles.sheet}>
              <UbText variant="rowTitle">{item.name}</UbText>
              <UbText variant="caption" tone="muted">
                {t('priceLists.rate.usual', {
                  amount: formatInr(item.sellingPrice),
                })}
              </UbText>
              <UbField
                testID="price-list-pin-rate"
                label={t('priceLists.pin.rate')}
                prefix="₹"
                value={rate}
                onChangeText={x => MONEY.test(x) && setRate(x)}
                keyboardType="decimal-pad"
                error={error ?? undefined}
              />
              <UbButton
                testID="price-list-pin-save"
                fullWidth
                busy={busy}
                onPress={() =>
                  Number(rate) > 0
                    ? void run(() =>
                        setPinnedRate(id, item.id, Number(rate).toFixed(2)),
                      )
                    : setError(t('validation.amount.required'))
                }
              >
                {t('priceLists.pin.action')}
              </UbButton>
            </View>
          ) : (
            <>
              <UbSearchInput
                testID="price-list-pin-search"
                value={find}
                onChange={setFind}
                placeholder={t('priceLists.pin.item')}
                clearLabel={t('moneybook.common.close')}
              />
              {found.length === 0 ? (
                <UbText variant="caption" tone="muted" style={styles.pad}>
                  {t('priceLists.pin.noItems')}
                </UbText>
              ) : (
                found.map(it => (
                  <UbSheetOption
                    key={it.id}
                    testID={`price-list-pin-item-${it.id}`}
                    label={it.name}
                    selected={false}
                    onPress={() => setItem(it)}
                  />
                ))
              )}
            </>
          )
        ) : null}
        {sheet === 'delete' && data ? (
          <View style={styles.sheet}>
            <UbText variant="body" tone="ink2">
              {t('priceLists.deleteBody', { count: data.list.partyCount })}
            </UbText>
            <UbButton
              testID="price-list-delete-confirm"
              variant="give"
              fullWidth
              busy={busy}
              onPress={async () => {
                setBusy(true);
                try {
                  await deletePriceList(id);
                  dispatch(snackbarShown({ message: t('priceLists.deleted') }));
                  nav.pop();
                } catch (thrown) {
                  setError(
                    toApiError(thrown).message || t('app.common.errorBody'),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {t('priceLists.delete')}
            </UbButton>
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  sheet: { padding: 16, gap: 12 },
  pad: { padding: 16 },
});
