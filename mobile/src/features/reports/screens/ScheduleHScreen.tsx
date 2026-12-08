import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbText, UbTiles } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { qtyText } from '../../sales/view-model/billDisplay';
import { resolveTaxPeriod, TAX_PRESETS, type TaxPreset } from '../api/registerService';
import { getScheduleH, type ScheduleHRow } from '../api/scheduleHService';

/**
 * Schedule H register, dev's `/reports/schedule-h` (G4) as its phone rows
 * draw it: the bill and date, the medicines under them with the patient,
 * and the doctor at the right — "Not written" in warning ink when a sale has
 * none, because that is the line an inspector asks about. The two counts
 * are the server's.
 */
export function ScheduleHScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<TaxPreset>('thisMonth');
  const [page, setPage] = useState<{ rows: ScheduleHRow[]; bills: number; withoutDoctor: number } | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getScheduleH(resolveTaxPeriod(preset, today), signal)
        .then((p) => {
          setPage(p);
          setFailed(null);
        })
        .catch((thrown) => {
          if (!signal?.aborted) setFailed(toApiError(thrown).status === 0 ? 'offline' : 'error');
        })
        .finally(() => setLoading(false));
    },
    [preset, today]
  );
  useEffect(() => {
    const c = new AbortController();
    setPage(null);
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (page) markReady('schedule-h');
  }, [page]);

  const body = (() => {
    if (!page && failed)
      return (
        <UbEmptyState
          testID="schedule-h-error"
          icon="wifi"
          tone="give"
          alert
          title={t('reports.scheduleH.error')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'app.common.errorBody')}
          action={
            <UbButton testID="schedule-h-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!page) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    if (!page.rows.length) return <UbEmptyState testID="schedule-h-empty" icon="bill" tone="muted" title={t('reports.scheduleH.empty.title')} description={t('reports.scheduleH.empty.body')} />;
    return (
      <>
        <UbTiles
          testID="schedule-h-counts"
          tiles={[
            { label: t('reports.scheduleH.count.bills', { n: '' }).trim(), value: String(page.bills), tone: 'ink' },
            { label: t('reports.scheduleH.count.withoutDoctor', { n: '' }).trim(), value: String(page.withoutDoctor), tone: page.withoutDoctor ? 'give' : 'teal' },
          ]}
        />
        <View>
          {page.rows.map((row, i) => (
            <UbListRow
              key={row.id}
              testID="schedule-h-row"
              title={`${row.number ?? '—'} · ${shortDate(row.date, today)}`}
              sub={row.medicines.map((m) => `${m.name} (${m.schedule}) × ${qtyText(m.qty)} ${m.unitCode}`).join(', ')}
              note={[row.customer ?? t('reports.scheduleH.quickSale'), row.patient ? t('reports.scheduleH.forPatient', { name: row.patient }) : null].filter(Boolean).join(' · ')}
              trailing={
                <UbText testID="schedule-h-doctor" variant="caption" tone={row.doctor ? 'ink' : 'warn'} numberOfLines={2} style={styles.doctor}>
                  {row.doctor ?? t('reports.scheduleH.noDoctor')}
                </UbText>
              }
              first={i === 0}
              last={i === page.rows.length - 1}
            />
          ))}
        </View>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-schedule-h" kind="pushed" title={t('reports.scheduleH.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'schedule-h-back' }}>
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={!!page && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        <UbText variant="body" tone="ink2">
          {t('reports.scheduleH.description')}
        </UbText>
        <UbChips<TaxPreset> testID="schedule-h-period" chips={TAX_PRESETS.map((p) => ({ value: p, label: t(`reports.period.${p}`) }))} selected={preset} onSelect={setPreset} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  doctor: { maxWidth: 120, textAlign: 'right' },
});
