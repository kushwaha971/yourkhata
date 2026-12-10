import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbButton,
  UbChips,
  UbEmptyState,
  UbListRow,
  UbScreen,
  UbSearchInput,
  UbSkeleton,
  UbStatusBanner,
  UbText,
  UbTiles,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import {
  getProfit,
  PROFIT_GROUPS,
  type ProfitGroup,
  type ProfitTotals,
  type ProfitRow,
} from '../api/profitService';
import {
  resolveTaxPeriod,
  TAX_PRESETS,
  type TaxPreset,
} from '../api/registerService';
import { useListExport } from '../../exports/useListExport';
import { profitParams } from '../api/profitService';

const neg = (v: string | null) => v !== null && Number(v) < 0;
const abs = (v: string) => v.replace(/^-/, '');

/**
 * Profit and loss, dev's `/reports/profit`: by item, customer, category or
 * bill over the tax period; the server's sales before GST, cost, profit (or
 * loss) with its margin, and profit after expenses; lines with no cost are
 * counted in sales and not in profit, and the page says how many.
 */
export function ProfitScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<TaxPreset>('thisMonth');
  const [group, setGroup] = useState<ProfitGroup>('item');
  const [q, setQ] = useState('');
  const [data, setData] = useState<{
    rows: ProfitRow[];
    totals: ProfitTotals;
    hasAny: boolean | null;
  } | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | 'noAccess' | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const exportIcon = useListExport('/reports/profit', profitParams({ group, q, ...resolveTaxPeriod(preset, today) }), { permission: 'reports.export', empty: data !== null && !data.rows.length });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getProfit({ group, q, ...resolveTaxPeriod(preset, today) }, signal)
        .then(d => {
          setData(d);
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
    [group, q, preset, today],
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
    if (data) markReady('profit');
  }, [data]);

  const body = (() => {
    if (failed === 'noAccess')
      return (
        <UbEmptyState
          testID="profit-no-access"
          icon="shield"
          tone="muted"
          title={t('reports.profit.noAccess.title')}
          description={t('reports.profit.noAccess.body')}
        />
      );
    if (!data && failed)
      return (
        <UbEmptyState
          testID="profit-error"
          icon="wifi"
          tone="give"
          alert
          title={t('reports.profit.error.title')}
          description={t(
            failed === 'offline'
              ? 'common.network.offline'
              : 'reports.profit.error.body',
          )}
          action={
            <UbButton testID="profit-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!data) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    if (data.hasAny === false)
      return (
        <UbEmptyState
          testID="profit-empty-book"
          icon="chart"
          tone="muted"
          title={t('reports.profit.emptyBook.title')}
          description={t('reports.profit.emptyBook.body')}
        />
      );
    const tt = data.totals;
    return (
      <>
        <UbTiles
          testID="profit-sales"
          tiles={[
            {
              label: t('reports.profit.tile.sales'),
              value: formatInr(tt.saleValue),
              tone: 'ink',
            },
            {
              label: t('reports.profit.tile.cost'),
              value:
                tt.cost !== null
                  ? formatInr(tt.cost)
                  : t('reports.profit.card.noCost'),
              tone: 'ink',
            },
          ]}
        />
        <UbTiles
          testID="profit-profit"
          tiles={[
            {
              label: t(
                neg(tt.profit)
                  ? 'reports.profit.tile.grossLoss'
                  : 'reports.profit.tile.gross',
              ),
              value: tt.profit !== null ? formatInr(abs(tt.profit)) : '—',
              tone: neg(tt.profit) ? 'give' : 'get',
              sub:
                tt.marginPct !== null
                  ? t('reports.profit.tile.margin', { value: tt.marginPct })
                  : undefined,
            },
            {
              label: t(
                neg(tt.netProfit)
                  ? 'reports.profit.tile.netLoss'
                  : 'reports.profit.tile.net',
              ),
              value: tt.netProfit !== null ? formatInr(abs(tt.netProfit)) : '—',
              tone: neg(tt.netProfit) ? 'give' : 'get',
              sub:
                tt.expenses !== null
                  ? `${t('reports.profit.tile.expenses')} ${formatInr(
                      tt.expenses,
                    )}`
                  : undefined,
            },
          ]}
        />
        {tt.uncostedLines > 0 ? (
          <UbStatusBanner
            testID="profit-uncosted"
            tone="warn"
            title={t('reports.profit.uncosted.title', {
              count: tt.uncostedLines,
            })}
          />
        ) : null}
        <UbText variant="caption" tone="muted">
          {t('reports.profit.basis')}
        </UbText>
        {data.rows.length === 0 ? (
          q.trim() ? (
            <UbEmptyState
              testID="profit-filtered"
              icon="search"
              tone="muted"
              title={t('reports.profit.filtered.title')}
              description={t('reports.profit.filtered.body')}
            />
          ) : (
            <UbEmptyState
              testID="profit-empty"
              icon="chart"
              tone="muted"
              title={t('reports.profit.empty.title')}
              description={t('reports.profit.empty.body')}
            />
          )
        ) : (
          <View>
            {data.rows.map((r, i) => (
              <UbListRow
                key={r.key}
                testID="profit-row"
                title={r.name ?? r.party ?? '—'}
                sub={[
                  t('reports.profit.card.sold', {
                    amount: formatInr(r.saleValue),
                  }),
                  r.marginPct !== null
                    ? t('reports.profit.percent', { value: r.marginPct })
                    : null,
                  r.uncostedLines > 0
                    ? t('reports.profit.uncostedRow', {
                        count: r.uncostedLines,
                      })
                    : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                amount={
                  r.profit !== null
                    ? formatInr(abs(r.profit))
                    : t('reports.profit.card.noCost')
                }
                amountWord={
                  r.profit !== null
                    ? t(
                        neg(r.profit)
                          ? 'reports.profit.card.loss'
                          : 'reports.profit.card.profit',
                      )
                    : undefined
                }
                tone={
                  r.profit === null ? 'muted' : neg(r.profit) ? 'give' : 'get'
                }
                first={i === 0}
                last={i === data.rows.length - 1}
              />
            ))}
          </View>
        )}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-profit"
      kind="pushed"
      title={t('reports.profit.title')}
      endIcon={exportIcon}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'profit-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={!!data && loading}
            onRefresh={() => load()}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbChips<TaxPreset>
          testID="profit-period"
          chips={TAX_PRESETS.map(p => ({
            value: p,
            label: t(`reports.period.${p}`),
          }))}
          selected={preset}
          onSelect={setPreset}
        />
        <UbChips<ProfitGroup>
          testID="profit-by"
          chips={PROFIT_GROUPS.map(g => ({
            value: g,
            label: t(`reports.profit.by.${g}`),
          }))}
          selected={group}
          onSelect={g => {
            setGroup(g);
            setQ('');
          }}
        />
        <UbSearchInput
          testID="profit-search"
          value={q}
          onChange={setQ}
          placeholder={t(`reports.profit.search.${group}`)}
          clearLabel={t('moneybook.common.close')}
        />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
});
