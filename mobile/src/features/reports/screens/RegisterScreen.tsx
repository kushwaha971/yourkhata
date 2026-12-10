import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSkeleton, UbTiles, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { getRegister, resolveTaxPeriod, TAX_PRESETS, type Register, type RegisterBook, type StatusFilter, type TaxPreset } from '../api/registerService';
import { useListExport } from '../../exports/useListExport';
import { registerParams, registerPath } from '../api/registerService';

const STATUSES: readonly StatusFilter[] = ['all', 'unpaid', 'paid'];

/**
 * Sales register and Purchase register, dev's `/reports/{sales,purchase}-
 * register`: the tax period (This month first, the GST quarters, This FY),
 * the status, cancelled bills on request; the server's taxable value, GST
 * and total over the period, and each bill with what is still due.
 */
export function RegisterScreen({ book }: Readonly<{ book: RegisterBook }>): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<TaxPreset>('thisMonth');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [includeVoid, setIncludeVoid] = useState(false);
  const [reg, setReg] = useState<Register | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | 'noAccess' | null>(null);
  const [loading, setLoading] = useState(false);
  const exportIcon = useListExport(registerPath(book), registerParams(book, { ...resolveTaxPeriod(preset, today), status, includeVoid }), { permission: 'reports.export', empty: reg !== null && !reg.rows.length });

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      getRegister(book, { ...resolveTaxPeriod(preset, today), status, includeVoid }, signal)
        .then((r) => {
          setReg(r);
          setFailed(null);
        })
        .catch((thrown) => {
          if (signal?.aborted) return;
          const e = toApiError(thrown);
          setFailed(e.status === 403 ? 'noAccess' : e.status === 0 ? 'offline' : 'error');
        })
        .finally(() => setLoading(false));
    },
    [book, preset, status, includeVoid, today]
  );
  useEffect(() => {
    const c = new AbortController();
    load(c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (reg) markReady(`register-${book}`);
  }, [reg, book]);

  const body = (() => {
    if (failed === 'noAccess') return <UbEmptyState testID="register-no-access" icon="shield" tone="muted" title={t('reports.register.noAccess.title')} description={t('reports.register.noAccess.body')} />;
    if (!reg && failed)
      return (
        <UbEmptyState
          testID="register-error"
          icon="wifi"
          tone="give"
          alert
          title={t('reports.register.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'reports.register.error.body')}
          action={
            <UbButton testID="register-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!reg) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    return (
      <>
        <UbTiles
          testID="register-totals"
          tiles={[
            { label: t('reports.register.tile.taxable'), value: formatInr(reg.taxable), tone: 'ink', sub: t('reports.register.tile.documents', { count: reg.count }) },
            { label: t('reports.register.tile.tax'), value: formatInr(reg.tax), tone: 'teal' },
          ]}
        />
        <UbTiles
          testID="register-total"
          tiles={[
            { label: t('reports.register.tile.total'), value: formatInr(reg.total), tone: 'ink' },
            { label: t('reports.register.column.due'), value: formatInr(reg.due), tone: Number(reg.due) > 0 ? 'give' : 'ink' },
          ]}
        />
        {reg.rows.length === 0 ? (
          status !== 'all' ? (
            <UbEmptyState testID="register-filtered" icon="search" tone="muted" title={t('reports.register.filtered.title')} description={t('reports.register.filtered.body')} />
          ) : (
            <UbEmptyState testID="register-empty" icon="bill" tone="muted" title={t('reports.register.filtered.title')} description={t('reports.register.empty.body')} />
          )
        ) : (
          <View>
            {reg.rows.map((r, i) => {
              const voided = r.status === 'void';
              const credit = r.kind === 'credit_note';
              return (
                <UbListRow
                  key={r.id}
                  testID="register-row"
                  title={r.partyName || (r.isWalkIn ? t('reports.register.walkIn') : r.number)}
                  sub={[r.number, shortDate(r.date, today)].join(' · ')}
                  amount={formatInr(r.grandTotal)}
                  amountWord={Number(r.amountDue) > 0 && !voided ? `${t('reports.register.column.due')} ${formatInr(r.amountDue)}` : undefined}
                  tone={voided ? 'muted' : 'ink'}
                  amountBadge={voided ? <UbBadge label={t('reports.register.badge.void')} tone="muted" /> : credit ? <UbBadge label={t('reports.register.badge.creditNote')} tone="info" /> : undefined}
                  first={i === 0}
                  last={i === reg.rows.length - 1}
                />
              );
            })}
          </View>
        )}
      </>
    );
  })();

  return (
    <UbScreen testID={`screen-register-${book}`} kind="pushed" title={t(`reports.shell.hub.${book === 'sales' ? 'salesRegister' : 'purchaseRegister'}.title`)} endIcon={exportIcon} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'register-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} refreshControl={<RefreshControl refreshing={!!reg && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbChips<TaxPreset> testID="register-period" chips={TAX_PRESETS.map((p) => ({ value: p, label: t(`reports.period.${p}`) }))} selected={preset} onSelect={setPreset} />
        <UbChips<StatusFilter> testID="register-status" chips={STATUSES.map((x) => ({ value: x, label: t(`reports.register.status.${x}`) }))} selected={status} onSelect={setStatus} />
        <UbToggleRow testID="register-void" label={t('reports.register.showVoid')} value={includeVoid} onChange={setIncludeVoid} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
});
