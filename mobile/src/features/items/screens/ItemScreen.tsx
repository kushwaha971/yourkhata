import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbBadge,
  UbButton,
  UbEmptyState,
  UbListRow,
  UbScreen,
  UbSection,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { taxRateLabel } from '../../../utils/taxRateLabel';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { archiveItem, fetchItem, selectItems } from '../redux/itemsSlice';
import {
  movementKey,
  movementTone,
  qtyText,
  stockBadge,
} from '../view-model/itemDisplay';

/**
 * One item, the web's `/items/[id]` (INV-03): price and tax, stock with its
 * value and reorder point, the recent stock movements, and the web's actions
 * — Adjust stock, Edit, Archive/Restore.
 */
export function ItemScreen({
  id,
}: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const { can } = usePermissions();
  const { item, itemStatus, stale } = useAppSelector(selectItems);
  const shown = item?.id === id ? item : null;
  const [busy, setBusy] = useState(false);
  const today = todayIst();

  const load = useCallback(() => dispatch(fetchItem({ id })), [dispatch, id]);
  useEffect(() => {
    const request = load();
    return () => request.abort();
  }, [load]);
  useEffect(() => {
    if (stale) void load();
  }, [stale, load]);
  useEffect(() => {
    if (shown) markReady('item');
  }, [shown]);

  const toggleArchive = async (): Promise<void> => {
    if (!shown) return;
    setBusy(true);
    const result = await dispatch(
      archiveItem({ id: shown.id, archived: shown.status === 'active' }),
    );
    setBusy(false);
    if (archiveItem.rejected.match(result))
      dispatch(
        snackbarShown({
          message: result.payload?.message ?? t('app.common.errorBody'),
        }),
      );
  };

  const line = (label: string, value: string, testID?: string) => (
    <View style={styles.line}>
      <UbText variant="body" tone="ink2" style={styles.flex}>
        {label}
      </UbText>
      <UbText testID={testID} variant="rowTitle" tabular>
        {value}
      </UbText>
    </View>
  );

  const body = (() => {
    if (!shown && itemStatus === 'missing')
      return (
        <UbEmptyState
          testID="item-missing"
          icon="box"
          tone="muted"
          title={t('items.detail.notFound.title')}
          description={t('items.detail.notFound.body')}
        />
      );
    if (!shown && itemStatus === 'failed')
      return (
        <UbEmptyState
          testID="item-error"
          icon="wifi"
          tone="give"
          alert
          title={t('items.detail.error.title')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="item-retry" fullWidth onPress={() => void load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!shown) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    const badge = shown.trackStock
      ? stockBadge(shown.stockStatus, shown.onHand)
      : null;
    return (
      <>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <View style={styles.cardTop}>
            <UbText
              testID="item-name"
              variant="sectionHead"
              style={styles.flex}
            >
              {shown.name}
            </UbText>
            {shown.status === 'archived' ? (
              <UbBadge label={t('items.list.filter.archived')} tone="muted" />
            ) : null}
            {badge ? (
              <UbBadge
                testID="item-badge"
                label={t(badge.key, badge.vars)}
                tone={badge.tone}
              />
            ) : null}
          </View>
          <UbText variant="caption" tone="muted">
            {`${shown.sku} · ${shown.unit.code} · ${t(
              shown.itemType === 'service'
                ? 'items.form.type.service'
                : 'items.form.type.goods',
            )}`}
          </UbText>
        </View>
        <UbSection head={t('items.detail.pricing.title')}>
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            {line(
              t('items.form.sellingPrice.label'),
              formatInr(shown.sellingPrice),
              'item-price',
            )}
            {shown.purchasePrice !== null
              ? line(
                  t('items.form.purchasePrice.label'),
                  formatInr(shown.purchasePrice),
                )
              : null}
            {line(
              t('items.form.tax.label'),
              shown.hsnSac
                ? t('items.detail.taxLine', {
                    name: taxRateLabel(
                      { code: shown.taxCode, name: shown.taxName },
                      t,
                    ),
                    hsn: shown.hsnSac,
                  })
                : taxRateLabel({ code: shown.taxCode, name: shown.taxName }, t),
            )}
          </View>
        </UbSection>
        <UbSection head={t('items.detail.stock.title')}>
          <View style={[styles.card, { backgroundColor: colours.surface }]}>
            {shown.trackStock ? (
              <>
                {line(
                  t('items.list.col.onHand'),
                  `${qtyText(shown.onHand ?? '0')} ${shown.unit.code}`,
                  'item-onhand',
                )}
                {shown.avgCost !== null
                  ? line(t('items.detail.avgCost'), formatInr(shown.avgCost))
                  : null}
                {shown.stockValue !== null
                  ? line(t('items.detail.value'), rupees(shown.stockValue))
                  : null}
                {shown.reorderPoint !== null
                  ? line(
                      t('items.detail.reorderPoint'),
                      `${qtyText(shown.reorderPoint)} ${shown.unit.code}`,
                    )
                  : null}
              </>
            ) : (
              <UbText variant="body" tone="muted">
                {t('items.detail.notTracked')}
              </UbText>
            )}
          </View>
        </UbSection>
        {shown.trackStock ? (
          <UbSection head={t('items.detail.movements')}>
            {shown.movements.length ? (
              <View>
                {shown.movements.map((m, i) => {
                  const out = m.qty.startsWith('-');
                  const qty = qtyText(m.qty.replace('-', ''));
                  return (
                    <UbListRow
                      key={m.id}
                      testID="item-movement"
                      title={
                        m.sourceNumber
                          ? `${t(movementKey(m))} · ${m.sourceNumber}`
                          : t(movementKey(m))
                      }
                      sub={`${shortDate(m.movementDate, today)} · ${t(
                        'items.movements.afterQty',
                        { qty: qtyText(m.onHandAfter) },
                      )}`}
                      tone={movementTone(m)}
                      amount={t(
                        out
                          ? 'items.movements.outLabel'
                          : 'items.movements.inLabel',
                        { qty },
                      )}
                      first={i === 0}
                      last={i === shown.movements.length - 1}
                    />
                  );
                })}
              </View>
            ) : (
              <UbEmptyState
                testID="item-nomoves"
                icon="box"
                tone="muted"
                title={t('items.movements.empty.title')}
                description={t('items.movements.empty.body')}
              />
            )}
          </UbSection>
        ) : null}
        {can('inventory.item.write') ? (
          <UbButton
            testID="item-archive"
            variant="text"
            busy={busy}
            onPress={() => void toggleArchive()}
          >
            {t(
              shown.status === 'active'
                ? 'items.detail.archive'
                : 'items.detail.restore',
            )}
          </UbButton>
        ) : null}
      </>
    );
  })();

  const footer =
    shown &&
    shown.status === 'active' &&
    (can('inventory.item.write') ||
      (shown.trackStock && can('inventory.stock.adjust'))) ? (
      <View
        style={[
          styles.foot,
          { backgroundColor: colours.surface, borderTopColor: colours.line },
        ]}
      >
        {/* fullWidth inside a flex box: a button merely stretched drew Hindi "बदलें" as "बद" (emulator, 5 Dec). */}
        {can('inventory.item.write') ? (
          <View style={styles.flex}>
            <UbButton
              testID="item-edit"
              variant="outline"
              fullWidth
              onPress={() => nav.push({ name: 'itemForm', id: shown.id })}
            >
              {t('items.detail.edit')}
            </UbButton>
          </View>
        ) : null}
        {shown.trackStock && can('inventory.stock.adjust') ? (
          <View style={styles.flex}>
            <UbButton
              testID="item-adjust"
              fullWidth
              onPress={() => nav.push({ name: 'stockAdjust', id: shown.id })}
            >
              {t('items.detail.adjust')}
            </UbButton>
          </View>
        ) : null}
      </View>
    ) : undefined;

  return (
    <UbScreen
      testID="screen-item"
      kind="pushed"
      title={shown?.name ?? t('items.list.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'item-back',
      }}
      footer={footer}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={!!shown && itemStatus === 'loading'}
            onRefresh={() => void load()}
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
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  foot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
});
