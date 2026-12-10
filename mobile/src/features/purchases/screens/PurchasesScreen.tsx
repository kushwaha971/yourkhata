import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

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
import {
  listPurchases,
  PURCHASE_TABS,
  TAB_NS,
  type PurchaseKind,
  type PurchasePage,
} from '../api/purchaseService';
import { useListExport } from '../../exports/useListExport';
import { PURCHASE_PATH, purchaseListParams } from '../api/purchaseService';

const PRESETS: readonly ExpensePreset[] = [
  'today',
  'yesterday',
  'thisWeek',
  'thisMonth',
  'lastMonth',
];
const TITLE: Readonly<Record<PurchaseKind, string>> = {
  purchase_bill: 'nav.purchases',
  purchase_order: 'nav.purchaseOrders',
  debit_note: 'nav.debitNotes',
};

/**
 * Dev's `PurchaseBillsListPageContent` for bills, orders or debit notes: the
 * status tabs with the server's counts, search, the period, the server's
 * count, total and what is left to pay, and each bill with what is due and
 * how late it is.
 */
export function PurchasesScreen({
  kind,
}: Readonly<{ kind: PurchaseKind }>): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const { can } = usePermissions();
  const canAdd = can('purchases.bill.write');
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<ExpensePreset>('thisMonth');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState<PurchasePage | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | 'noAccess' | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  // Dev exports bills and debit notes, not orders.
  const exportIcon = useListExport(PURCHASE_PATH[kind], purchaseListParams({ tab, q, page: 1, ...resolvePreset(preset, today) }), { permission: kind === 'purchase_order' ? null : 'reports.export', empty: !!page && !page.rows.length });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      listPurchases(
        kind,
        { tab, q, page: 1, ...resolvePreset(preset, today) },
        signal,
      )
        .then(p => {
          setPage(p);
          setFailed(null);
        })
        .catch(thrown => {
          if (signal?.aborted) return;
          const e = toApiError(thrown);
          setFailed(
            e.status === 403
              ? 'noAccess'
              : e.status === 0
              ? 'offline'
              : 'error',
          );
        })
        .finally(() => setLoading(false));
    },
    [kind, tab, q, preset, today],
  );
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => load(c.signal), q ? 300 : 0);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [load, q]);
  useEffect(() => {
    if (page) markReady(`purchases-${kind}`);
  }, [page, kind]);

  const daysLate = (due: string | null) =>
    due
      ? Math.max(
          0,
          Math.round((Date.parse(today) - Date.parse(due)) / 86_400_000),
        )
      : 0;
  const body = (() => {
    if (failed === 'noAccess')
      return (
        <UbEmptyState
          testID="purchases-no-access"
          icon="shield"
          tone="muted"
          title={t('purchases.noAccess.title')}
          description={t('purchases.noAccess.body')}
        />
      );
    if (!page && failed)
      return (
        <UbEmptyState
          testID="purchases-error"
          icon="wifi"
          tone="give"
          alert
          title={t('purchases.list.error.title')}
          description={t(
            failed === 'offline'
              ? 'common.network.offline'
              : 'purchases.list.error.body',
          )}
          action={
            <UbButton testID="purchases-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page)
      return <UbSkeleton count={5} label={t('purchases.list.loading')} />;
    if (page.rows.length === 0)
      return tab !== 'all' || q.trim() ? (
        <UbEmptyState
          testID="purchases-filtered"
          icon="search"
          tone="muted"
          title={t('purchases.empty.filtered')}
          description={t('purchases.empty.filteredBody')}
        />
      ) : (
        <UbEmptyState
          testID="purchases-empty"
          icon="truck"
          tone="muted"
          title={t('purchases.empty.first')}
          description={t('purchases.empty.firstBody')}
        />
      );
    return (
      <>
        <UbTiles
          testID="purchases-totals"
          tiles={[
            {
              label: t('purchases.total.bought'),
              value: formatInr(page.grandTotal),
              tone: 'ink',
              sub: `${t('purchases.total.count')} ${page.count}`,
            },
            {
              label: t('purchases.total.toPay'),
              value: formatInr(page.amountDue),
              tone: Number(page.amountDue) > 0 ? 'give' : 'ink',
            },
          ]}
        />
        <View>
          {page.rows.map((row, i) => {
            const due =
              Number(row.amountDue) > 0 &&
              row.status !== 'void' &&
              row.status !== 'draft';
            const late = row.isOverdue ? daysLate(row.dueOn) : 0;
            const status = row.isOverdue ? 'overdue' : row.status;
            return (
              <UbListRow
                key={row.id}
                testID="purchase-row"
                title={row.party?.name ?? row.number ?? ''}
                sub={[
                  row.supplierInvoiceNumber ?? row.number,
                  shortDate(row.documentDate, today),
                  late > 0
                    ? t('purchases.list.daysLate', { days: late })
                    : row.dueOn && due
                    ? t('purchases.list.dueOn', {
                        date: shortDate(row.dueOn, today),
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                amount={formatInr(due ? row.amountDue : row.grandTotal)}
                tone={row.isOverdue ? 'give' : 'ink'}
                amountBadge={
                  <UbBadge
                    label={t(`purchases.status.${status}`)}
                    tone={
                      status === 'overdue' || status === 'void'
                        ? 'give'
                        : status === 'paid'
                        ? 'get'
                        : 'muted'
                    }
                  />
                }
                first={i === 0}
                last={i === page.rows.length - 1}
                chevron
                onPress={() => nav.push({ name: 'purchase', kind, id: row.id })}
              />
            );
          })}
        </View>
      </>
    );
  })();

  return (
    <UbScreen
      testID={`screen-purchases-${kind}`}
      kind="pushed"
      title={t(TITLE[kind])}
      endIcon={exportIcon}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'purchases-back',
      }}
      // A debit note starts from the bill it returns (Return goods on the bill), as on the web.
      overlay={
        kind !== 'debit_note' && canAdd ? (
          <UbFab
            testID="purchases-new"
            label={t(
              kind === 'purchase_order'
                ? 'purchases.order.new'
                : 'purchases.editor.newTitle',
            )}
            onPress={() => nav.push({ name: 'newPurchase', kind })}
          />
        ) : null
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={!!page && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbSearchInput
          testID="purchases-search"
          value={q}
          onChange={setQ}
          placeholder={t('purchases.search.placeholder')}
          clearLabel={t('moneybook.common.close')}
        />
        <UbChips<ExpensePreset>
          testID="purchases-period"
          chips={PRESETS.map(p => ({
            value: p,
            label: t(`expenses.period.${p}`),
          }))}
          selected={preset}
          onSelect={setPreset}
        />
        <UbChips<string>
          testID="purchases-tab"
          chips={PURCHASE_TABS[kind].map(x => ({
            value: x,
            label:
              page?.counts[x] != null && x !== 'all'
                ? `${t(`${TAB_NS[kind]}.${x}`)} ${page.counts[x]}`
                : t(`${TAB_NS[kind]}.${x}`),
          }))}
          selected={tab}
          onSelect={setTab}
        />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 96, gap: 12, flexGrow: 1 },
});
