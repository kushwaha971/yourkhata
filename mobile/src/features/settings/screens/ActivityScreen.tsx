import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbChips, UbEmptyState, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { actionLabel, actorLabel, AUDIT_GROUPS, entityTypeLabel, fullDiff, listAudit, periodRange, type AuditPeriod, type AuditRow } from '../api/auditService';

const PERIODS: readonly AuditPeriod[] = ['today', 'last7', 'last30'];

/**
 * Activity, dev's `/settings/activity`: who did what and when, Today first,
 * the type-of-activity filter and search; each row opens what changed,
 * before and after, and the reason when one was given.
 */
export function ActivityScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [period, setPeriod] = useState<AuditPeriod>('today');
  const [group, setGroup] = useState('');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [failed, setFailed] = useState<'offline' | 'error' | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState<AuditRow | null>(null);

  const load = useCallback(
    (signal?: AbortSignal) => {
      setLoading(true);
      const { from, to } = periodRange(period, today);
      listAudit({ dateFrom: from, dateTo: to, group: group || null, q, page: 1 }, signal)
        .then((r) => {
          setRows(r.rows);
          setFailed(null);
        })
        .catch((thrown) => !signal?.aborted && setFailed(toApiError(thrown).status === 0 ? 'offline' : 'error'))
        .finally(() => setLoading(false));
    },
    [period, group, q, today]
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
    if (rows) markReady('activity');
  }, [rows]);

  const time = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const clock = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
    const day = new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 10);
    return day === today ? clock : `${shortDate(day, today)}, ${clock}`;
  };
  const body = (() => {
    if (!rows && failed)
      return (
        <UbEmptyState
          testID="activity-error"
          icon="wifi"
          tone="give"
          alert
          title={t('audit.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'audit.error.body')}
          action={
            <UbButton testID="activity-retry" fullWidth onPress={() => load()}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!rows) return <UbSkeleton count={6} label={t('app.common.loading')} />;
    if (rows.length === 0)
      return group || q.trim() ? (
        <UbEmptyState testID="activity-filtered" icon="search" tone="muted" title={t('audit.empty.filtered.title')} description={t('audit.empty.filtered.body')} />
      ) : (
        <UbEmptyState testID="activity-empty" icon="today" tone="muted" title={t(period === 'today' ? 'audit.empty.today' : 'audit.empty.period')} description={t('audit.empty.body')} />
      );
    return (
      <View>
        {rows.map((r, i) => (
          <UbListRow
            key={r.id}
            testID="activity-row"
            title={`${actionLabel(r.action, t)} · ${r.entityLabel || entityTypeLabel(r.entityType, t)}`}
            sub={`${actorLabel(r, t)} · ${time(r.createdAt)}`}
            first={i === 0}
            last={i === rows.length - 1}
            chevron
            onPress={() => setOpen(r)}
          />
        ))}
      </View>
    );
  })();

  const diff = open ? fullDiff(open, t) : [];
  return (
    <UbScreen testID="screen-activity" kind="pushed" title={t('audit.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'activity-back' }}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={!!rows && loading} onRefresh={() => load()} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">
          {t('audit.subtitle')}
        </UbText>
        <UbSearchInput testID="activity-search" value={q} onChange={setQ} placeholder={t('audit.search.placeholder')} clearLabel={t('moneybook.common.close')} />
        <UbChips<AuditPeriod> testID="activity-period" chips={PERIODS.map((p) => ({ value: p, label: t(`audit.period.${p}`) }))} selected={period} onSelect={setPeriod} />
        <UbChips<string> testID="activity-group" chips={[{ value: '', label: t('audit.filter.action.all') }, ...AUDIT_GROUPS.map((g) => ({ value: g, label: t(`audit.group.${g}`) }))]} selected={group} onSelect={setGroup} />
        {body}
      </ScrollView>
      <UbActionSheet open={!!open} onClose={() => setOpen(null)} title={open ? actionLabel(open.action, t) : ''} closeLabel={t('moneybook.common.close')}>
        {open ? (
          <View style={styles.sheet}>
            <UbText variant="caption" tone="muted">{`${actorLabel(open, t)} · ${time(open.createdAt)}`}</UbText>
            <UbText variant="sectionHead">{t('audit.detail.changes')}</UbText>
            {diff.length === 0 ? (
              <UbText variant="body" tone="ink2">
                {t('audit.detail.noChanges')}
              </UbText>
            ) : (
              diff.map((l) => (
                <View key={l.key} testID="activity-change" style={styles.change}>
                  <UbText variant="rowTitle">{l.label}</UbText>
                  <UbText variant="caption" tone="muted">
                    {t('audit.detail.beforeAfter', { before: l.before, after: l.after })}
                  </UbText>
                </View>
              ))
            )}
            {open.reason ? (
              <>
                <UbText variant="sectionHead">{t('audit.detail.reason')}</UbText>
                <UbText variant="body">{open.reason}</UbText>
              </>
            ) : null}
          </View>
        ) : null}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  sheet: { padding: 16, gap: 10 },
  change: { gap: 2 },
});
