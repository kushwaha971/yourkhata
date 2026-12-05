import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbPillTabs, UbScreen, UbSkeleton, UbStatusBanner, UbText, UbTiles } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import {
  AGING_BUCKETS,
  AGING_ORDERINGS,
  DEFAULT_ORDERING,
  getLedgerAging,
  getLedgerSummary,
  getTagNames,
  oldestBucket,
  type AgingKind,
  type AgingPage,
  type AgingRow,
} from '../api/agingService';

const ORDER_LABEL: Readonly<Record<(typeof AGING_ORDERINGS)[number], string>> = {
  '-90_plus': 'ledger.aging.bucket.90_plus',
  '-total': 'ledger.aging.total',
  name: 'ledger.aging.column.party',
};

/**
 * Old dues, dev's `/reports/aging` — "Money to collect" and "Money to pay" on the
 * Reports list (LED-09): the two sides as tabs carrying
 * the position (`/ledger/summary`), the as-of date (never in the future), the
 * tag filter once there are tags, the four bucket totals over the filtered
 * set with only 90+ painted as a problem, and each party with its oldest
 * money — oldest first, as a collection round is worked.
 */
export function AgingScreen({ kind: initialKind = 'receivable' }: Readonly<{ kind?: AgingKind }> = {}): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [kind, setKind] = useState<AgingKind>(initialKind);
  const [asOf, setAsOf] = useState(today);
  const [asOfText, setAsOfText] = useState(today);
  const [tag, setTag] = useState<string | null>(null);
  const [ordering, setOrdering] = useState<string>(DEFAULT_ORDERING);
  const [report, setReport] = useState<AgingPage | null>(null);
  const [rows, setRows] = useState<AgingRow[]>([]);
  const [summary, setSummary] = useState<{ receivable: string; payable: string } | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [failed, setFailed] = useState<{ kind: 'offline' | 'error' | 'noAccess'; message?: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const future = asOf > today;

  const load = useCallback(
    (page: number, signal?: AbortSignal) => {
      if (future) return;
      setLoading(true);
      getLedgerAging({ kind, asOf, tag, ordering, page }, signal)
        .then((p) => {
          setReport(p);
          setRows((prev) => (page > 1 ? [...prev, ...p.rows] : p.rows));
          setFailed(null);
        })
        .catch((thrown) => {
          if (signal?.aborted) return;
          const e = toApiError(thrown);
          setFailed(e.status === 403 ? { kind: 'noAccess' } : e.status === 0 ? { kind: 'offline' } : { kind: 'error', message: e.message });
        })
        .finally(() => setLoading(false));
    },
    [kind, asOf, tag, ordering, future]
  );
  useEffect(() => {
    const c = new AbortController();
    load(1, c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    const c = new AbortController();
    getLedgerSummary(c.signal).then(setSummary, () => undefined);
    getTagNames(c.signal).then(setTags, () => undefined);
    return () => c.abort();
  }, []);
  useEffect(() => {
    if (report) markReady('aging');
  }, [report]);

  const commitAsOf = (x: string) => {
    setAsOfText(x);
    if (/^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x))) setAsOf(x);
  };
  const more = !!report && rows.length < report.total;
  const filtered = !!tag;

  const body = (() => {
    if (failed?.kind === 'noAccess')
      return <UbEmptyState testID="aging-no-access" icon="shield" tone="muted" title={t('ledger.aging.noAccess.title')} description={t('ledger.aging.noAccess.body')} />;
    if (future) return <UbStatusBanner testID="aging-future" tone="give" title={t('ledger.aging.asOf.future')} />;
    if (!report && failed)
      return (
        <UbEmptyState
          testID="aging-error"
          icon="wifi"
          tone="give"
          alert
          title={t('ledger.aging.error.title')}
          description={failed.kind === 'offline' ? t('common.network.offline') : (failed.message ?? t('ledger.aging.error.body'))}
          action={
            <UbButton testID="aging-retry" fullWidth onPress={() => load(1)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!report) return <UbSkeleton count={5} label={t('ledger.aging.loading')} />;
    if (rows.length === 0)
      return filtered ? (
        <UbEmptyState
          testID="aging-filtered"
          icon="search"
          tone="muted"
          title={t('ledger.aging.filtered.title')}
          description={t('ledger.aging.filtered.body')}
          action={
            <UbButton testID="aging-clear" variant="outline" fullWidth onPress={() => setTag(null)}>
              {t('common.action.clearFilters')}
            </UbButton>
          }
        />
      ) : (
        // Nothing outstanding is GOOD news on this screen (§9).
        <UbEmptyState testID="aging-empty" icon="check" tone="get" title={t('ledger.aging.empty.title')} description={t('ledger.aging.empty.body')} />
      );
    return (
      <>
        {/* §7 — youngest first; only the oldest is painted as a problem. */}
        <UbTiles
          testID="aging-buckets-young"
          tiles={AGING_BUCKETS.slice(0, 2).map((b) => ({ label: t(`ledger.aging.bucket.${b}`), value: formatInr(report.totals[b]), tone: 'ink' as const }))}
        />
        <UbTiles
          testID="aging-buckets-old"
          tiles={AGING_BUCKETS.slice(2).map((b) => ({ label: t(`ledger.aging.bucket.${b}`), value: formatInr(report.totals[b]), tone: b === '90_plus' ? ('give' as const) : ('ink' as const) }))}
        />
        <UbText variant="caption" tone="muted">
          {t(`ledger.aging.caption.${kind}`)}
        </UbText>
        <View>
          {rows.map((row, i) => {
            const oldest = oldestBucket(row.amounts);
            return (
              <UbListRow
                key={row.partyId}
                testID="aging-row"
                accessibilityLabel={t('ledger.aging.open', { name: row.partyName })}
                title={row.partyName}
                sub={oldest ? t('ledger.aging.oldest', { amount: formatInr(oldest.amount), bucket: t(`ledger.aging.bucket.${oldest.bucket}`) }) : undefined}
                amount={formatInr(row.amounts.total)}
                tone={oldest?.bucket === '90_plus' ? 'give' : undefined}
                first={i === 0}
                last={i === rows.length - 1}
                chevron
                onPress={() => nav.push({ name: 'party', id: row.partyId })}
              />
            );
          })}
        </View>
        {more ? (
          <UbButton testID="aging-more" variant="outline" fullWidth busy={loading} onPress={() => load(report.page + 1)}>
            {t('common.grid.nextPage')}
          </UbButton>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-aging" kind="pushed" title={t('ledger.aging.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'aging-back' }}>
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={!!report && loading} onRefresh={() => load(1)} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        {/* The tabs ARE the position: the two figures are the tab labels. */}
        <UbPillTabs<AgingKind>
          testID="aging-side"
          tabs={(['receivable', 'payable'] as const).map((k) => ({ value: k, label: `${t(`ledger.aging.${k}`)} ${summary ? formatInr(summary[k]) : '—'}` }))}
          value={kind}
          onChange={setKind}
        />
        <UbField
          testID="aging-as-of"
          label={t('ledger.aging.asOf')}
          placeholder={today}
          value={asOfText}
          onChangeText={commitAsOf}
          keyboardType="numbers-and-punctuation"
          maxLength={10}
        />
        {tags.length > 0 || tag ? (
          <UbChips<string>
            testID="aging-tag"
            chips={[{ value: '', label: t('parties.tags.filter.placeholder') }, ...tags.map((n) => ({ value: n, label: n }))]}
            selected={tag ?? ''}
            onSelect={(v) => setTag(v || null)}
          />
        ) : null}
        <UbChips<string>
          testID="aging-order"
          chips={AGING_ORDERINGS.map((o) => ({ value: o, label: t(ORDER_LABEL[o]) }))}
          selected={ordering}
          onSelect={setOrdering}
        />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
});
