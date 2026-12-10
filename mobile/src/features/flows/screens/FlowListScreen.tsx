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
import { resolvePreset as resolveStatementPreset } from '../../statement/api/statementService';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import {
  FLOW_NS,
  FLOW_STAT,
  FLOW_TABS,
  listFlow,
  type FlowKind,
  type FlowPage,
} from '../api/flowService';
import { useListExport } from '../../exports/useListExport';
import { FLOW_PATH, flowListParams } from '../api/flowService';

// Dev's INVOICE_PRESETS (the bills lists' periods): no "Last month", and both financial years.
type Preset = Exclude<ExpensePreset, 'lastMonth'> | 'lastFy';
const PRESETS: readonly Preset[] = [
  'today',
  'yesterday',
  'thisWeek',
  'thisMonth',
  'thisFy',
  'lastFy',
];
/** Dev's `resolveInvoicePreset`: Last FY from the statement's rule, the rest from the expenses one. */
const resolve = (
  p: Preset,
  today: string,
): { dateFrom: string; dateTo: string } => {
  if (p !== 'lastFy') return resolvePreset(p, today);
  const r = resolveStatementPreset('lastFy', today);
  return { dateFrom: r.dateFrom ?? today, dateTo: r.dateTo ?? today };
};
const NAV: Readonly<Record<FlowKind, string>> = {
  estimate: 'nav.estimates',
  credit_note: 'nav.creditNotes',
  sales_order: 'nav.salesOrders',
  delivery_challan: 'nav.challans',
};

/**
 * The web's `SalesFlowListPageContent` for one kind: the period (This month
 * first), the kind's status tabs with the server's counts, search, the
 * server's count and total over the filtered set, and each document's state.
 * A credit note has no New: a return starts from the bill it returns.
 */
export function FlowListScreen({
  kind,
}: Readonly<{ kind: FlowKind }>): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const { can } = usePermissions();
  const today = useMemo(() => todayIst(), []);
  const ns = FLOW_NS[kind];
  const [preset, setPreset] = useState<Preset>('thisMonth');
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState<FlowPage | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | 'noAccess' | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  // Dev's flowExportPath: estimates and credit notes export; orders and challans have none.
  const exportIcon = useListExport(FLOW_PATH[kind], flowListParams({ tab, q, page: 1, ...resolve(preset, today) }), { permission: kind === 'estimate' || kind === 'credit_note' ? 'reports.export' : null, empty: !!page && !page.rows.length });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      listFlow(kind, { tab, q, page: 1, ...resolve(preset, today) }, signal)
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
    if (page) markReady(`flow-${kind}`);
  }, [page, kind]);

  const filtered = tab !== 'all' || !!q.trim();
  const body = (() => {
    if (failed === 'noAccess')
      return (
        <UbEmptyState
          testID="flow-no-access"
          icon="shield"
          tone="muted"
          title={t('sales.noAccess.title')}
          description={t('sales.noAccess.body')}
        />
      );
    if (!page && failed)
      return (
        <UbEmptyState
          testID="flow-error"
          icon="wifi"
          tone="give"
          alert
          title={t('sales.list.error.title')}
          description={t(
            failed === 'offline'
              ? 'common.network.offline'
              : 'sales.list.error.body',
          )}
          action={
            <UbButton testID="flow-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    if (page.rows.length === 0)
      return filtered ? (
        <UbEmptyState
          testID="flow-filtered"
          icon="search"
          tone="muted"
          title={t(`${ns}.empty.filtered`)}
          description={t('sales.empty.filteredBody')}
        />
      ) : (
        <UbEmptyState
          testID="flow-empty"
          icon="bill"
          tone="muted"
          title={t(`${ns}.empty.first`)}
          description={t(`${ns}.empty.firstBody`)}
        />
      );
    return (
      <>
        <UbTiles
          testID="flow-totals"
          tiles={[
            { label: t(`${ns}.count`), value: String(page.count), tone: 'ink' },
            {
              label: t(FLOW_STAT[kind]),
              value: formatInr(page.grandTotal),
              tone: 'teal',
            },
          ]}
        />
        <View>
          {page.rows.map((row, i) => (
            <UbListRow
              key={row.id}
              testID="flow-row"
              title={row.partyName || row.walkInName || row.number}
              sub={[row.number, shortDate(row.documentDate, today)]
                .filter(Boolean)
                .join(' · ')}
              amount={formatInr(row.grandTotal)}
              amountBadge={
                <UbBadge
                  label={t(`sales.status.${row.status}`)}
                  tone={
                    row.status === 'draft'
                      ? 'muted'
                      : row.status === 'void' ||
                        row.status === 'cancelled' ||
                        row.status === 'rejected'
                      ? 'give'
                      : 'teal'
                  }
                />
              }
              first={i === 0}
              last={i === page.rows.length - 1}
              chevron
              onPress={() => nav.push({ name: 'flow', kind, id: row.id })}
            />
          ))}
        </View>
      </>
    );
  })();

  return (
    <UbScreen
      testID={`screen-flow-${kind}`}
      kind="pushed"
      title={t(NAV[kind])}
      endIcon={exportIcon}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'flow-back',
      }}
      // A credit note starts from the bill it returns (Return goods on the bill), as on the web.
      overlay={
        kind !== 'credit_note' &&
        can(
          kind === 'estimate' ? 'sales.estimate.write' : 'sales.invoice.write',
        ) ? (
          <UbFab
            testID="flow-new"
            label={t(`${ns}.new`)}
            onPress={() => nav.push({ name: 'newBill', docKind: kind })}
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
          testID="flow-search"
          value={q}
          onChange={setQ}
          placeholder={t('sales.search.placeholder')}
          clearLabel={t('moneybook.common.close')}
        />
        <UbChips<Preset>
          testID="flow-period"
          chips={PRESETS.map(p => ({
            value: p,
            label: t(`sales.period.${p}`),
          }))}
          selected={preset}
          onSelect={setPreset}
        />
        <UbChips<string>
          testID="flow-tab"
          chips={FLOW_TABS[kind].map(x => ({
            value: x,
            label:
              page?.tabs[x] != null && x !== 'all'
                ? `${t(`${ns}.tab.${x}`)} ${page.tabs[x]}`
                : t(`${ns}.tab.${x}`),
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
