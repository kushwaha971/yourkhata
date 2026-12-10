import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSection, UbSkeleton, UbStatusBanner, UbText, UbTiles } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { getGstSummary, type GstRate, type GstSummary } from '../api/gstService';
import { resolveTaxPeriod, TAX_PRESETS, type TaxPreset } from '../api/registerService';
import { useListExport } from '../../exports/useListExport';

/**
 * GST summary, dev's `/reports/gst-summary`: Net GST to pay (or credit
 * carried forward) with the GSTR-3B due date, Output GST and the ITC
 * against it, taxable sales; Ready to file or the issues to fix first;
 * sales and purchases by rate; and the composition figure for a
 * composition dealer. A business not registered for GST is sent to its
 * business details.
 */
export function GstScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<TaxPreset>('thisMonth');
  const [gst, setGst] = useState<GstSummary | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | 'noAccess' | 'unregistered' | null>(null);
  const [loading, setLoading] = useState(false);
  const period = resolveTaxPeriod(preset, today);
  const exportIcon = useListExport('/reports/gst-summary', { date_from: period.dateFrom, date_to: period.dateTo }, { permission: 'reports.export', empty: gst !== null && gst.documentCount === 0 });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getGstSummary(resolveTaxPeriod(preset, today), signal)
        .then((g) => {
          setGst(g);
          setFailed(null);
        })
        .catch((thrown) => {
          if (signal?.aborted) return;
          const e = toApiError(thrown);
          // The server refuses an unregistered business with 409 gst_not_registered; dev shows the
          // "not registered" state for it, not a failure (emulator, 5 Dec).
          setFailed(e.code === 'gst_not_registered' ? 'unregistered' : e.status === 403 ? 'noAccess' : e.status === 0 ? 'offline' : 'error');
        })
        .finally(() => setLoading(false));
    },
    [preset, today]
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (gst) markReady('gst');
  }, [gst]);

  const rateRows = (rows: GstRate[], id: string) => (
    <View>
      {rows.map((r, i) => (
        <UbListRow
          key={r.key}
          testID={id}
          title={`${r.taxCode} ${r.taxRate}%`}
          sub={`${t('reports.gst.column.taxable')} ${formatInr(r.taxable)}`}
          amount={formatInr(r.tax)}
          first={i === 0}
          last={i === rows.length - 1}
        />
      ))}
    </View>
  );

  const body = (() => {
    if (failed === 'noAccess') return <UbEmptyState testID="gst-no-access" icon="shield" tone="muted" title={t('reports.gst.noAccess.title')} description={t('reports.gst.noAccess.body')} />;
    if (failed === 'unregistered' || gst?.gstType === 'unregistered')
      return (
        <UbEmptyState
          testID="gst-unregistered"
          icon="shield"
          tone="muted"
          title={t('reports.gst.unregistered.title')}
          description={t('reports.gst.unregistered.body')}
          action={
            <UbButton testID="gst-open-profile" fullWidth onPress={() => nav.push({ name: 'businessProfile' })}>
              {t('reports.gst.unregistered.action')}
            </UbButton>
          }
        />
      );
    if (!gst && failed)
      return (
        <UbEmptyState
          testID="gst-error"
          icon="wifi"
          tone="give"
          alert
          title={t('reports.gst.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'app.common.errorBody')}
          action={
            <UbButton testID="gst-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!gst) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    const range = resolveTaxPeriod(preset, today);
    // Dev's rule: empty only with no sales AND no purchases — a shop that only bought still
    // has its ITC to see (credit carried forward; emulator, 5 Dec).
    if (gst.documentCount === 0 && !gst.inward?.rows.length)
      return <UbEmptyState testID="gst-empty" icon="bill" tone="muted" title={t('reports.gst.empty.title')} description={t('reports.gst.empty.body', { from: shortDate(range.dateFrom, ''), to: shortDate(range.dateTo, '') })} />;
    const credit = !!gst.net && gst.net.total.startsWith('-');
    const issues = gst.exceptions.length;
    return (
      <>
        {gst.composition ? (
          <UbStatusBanner
            tone="info"
            title={t('reports.gst.composition.title')}
            description={t('reports.gst.composition.body', { turnover: formatInr(gst.composition.turnover), rate: gst.composition.rate, tax: formatInr(gst.composition.tax) })}
          />
        ) : null}
        <UbTiles
          testID="gst-net"
          tiles={[
            {
              label: t(credit ? 'reports.gst.tile.carryForward' : 'reports.gst.tile.net'),
              value: gst.net ? formatInr(gst.net.total.replace(/^-/, '')) : '—',
              tone: credit ? 'get' : 'give',
              sub: gst.gstr3bDue ? t('reports.gst.tile.due', { date: shortDate(gst.gstr3bDue, '') }) : undefined,
            },
            { label: t('reports.gst.tile.taxable'), value: gst.outward ? formatInr(gst.outward.taxable) : '—', tone: 'ink', sub: t('reports.gst.tile.documents', { count: gst.documentCount }) },
          ]}
        />
        <UbTiles
          testID="gst-flows"
          tiles={[
            { label: t('reports.gst.tile.output'), value: gst.net ? formatInr(gst.net.outputTax) : '—', tone: 'ink', sub: t('reports.gst.figure.output') },
            { label: t('reports.gst.tile.itc'), value: gst.net ? formatInr(gst.net.itc) : '—', tone: 'get', sub: t('reports.gst.figure.itc') },
          ]}
        />
        <View style={styles.strip}>
          <UbBadge testID="gst-strip" label={issues === 0 ? t('reports.gst.strip.ready') : t('reports.gst.strip.issues', { count: issues })} tone={issues === 0 ? 'get' : 'warn'} />
        </View>
        {issues ? (
          <UbSection head={t('reports.gst.section.exceptions')}>
            <UbText variant="caption" tone="muted">
              {t('reports.gst.hint.exceptions')}
            </UbText>
            <View>
              {gst.exceptions.map((e, i) => (
                <UbListRow key={e.id} testID="gst-issue" title={[e.number, e.party].filter(Boolean).join(' · ')} sub={e.message} first={i === 0} last={i === gst.exceptions.length - 1} />
              ))}
            </View>
          </UbSection>
        ) : null}
        {gst.outward?.rows.length ? (
          <UbSection head={t('reports.gst.section.outward')}>
            <UbText variant="caption" tone="muted">
              {t('reports.gst.hint.outward')}
            </UbText>
            {rateRows(gst.outward.rows, 'gst-outward')}
          </UbSection>
        ) : null}
        {gst.inward?.rows.length ? (
          <UbSection head={t('reports.gst.section.inward')}>
            <UbText variant="caption" tone="muted">
              {t('reports.gst.hint.inward')}
            </UbText>
            {rateRows(gst.inward.rows, 'gst-inward')}
          </UbSection>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-gst" kind="pushed" title={t('reports.gst.title')} endIcon={exportIcon} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'gst-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={!!gst && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbChips<TaxPreset> testID="gst-period" chips={TAX_PRESETS.map((p) => ({ value: p, label: t(`reports.period.${p}`) }))} selected={preset} onSelect={setPreset} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  strip: { flexDirection: 'row' },
});
