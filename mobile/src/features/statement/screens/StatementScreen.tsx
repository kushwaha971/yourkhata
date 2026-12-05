import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbScreen, UbSkeleton, UbStatusBanner, UbText, UbTiles, UbToggleRow } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { BRAND } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import {
  amountLabelId,
  balanceDirection,
  DEFAULT_PRESET,
  getStatement,
  resolvePreset,
  localiseNarration,
  rowTitleId,
  STATEMENT_PRESETS,
  unsigned,
  type Statement,
  type StatementPreset,
  type StatementRow,
} from '../api/statementService';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A party's statement, the web's `/parties/[id]/statement` (LED-04): the
 * period (This year first, or custom dates), Show corrections, Brought
 * forward · You gave · You got · Closing balance from the server, the
 * before-opening warning, every row with the balance after it, older rows
 * by cursor, and Print / Save PDF on the website.
 */
export function StatementScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const today = useMemo(() => todayIst(), []);
  const [preset, setPreset] = useState<StatementPreset>(DEFAULT_PRESET);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(today);
  const [corrections, setCorrections] = useState(false);
  const [book, setBook] = useState<Statement | null>(null);
  const [rows, setRows] = useState<StatementRow[]>([]);
  const [failed, setFailed] = useState<'offline' | 'error' | 'noAccess' | null>(null);
  const [loading, setLoading] = useState(false);

  const range = preset === 'custom' ? { dateFrom: DATE.test(from) ? from : null, dateTo: DATE.test(to) ? to : null } : resolvePreset(preset, today);
  const inverted = !!range.dateFrom && !!range.dateTo && range.dateFrom > range.dateTo;
  const { dateFrom, dateTo } = range;

  const load = useCallback(
    (cursor: string | null, signal?: AbortSignal) => {
      if (inverted) return;
      setLoading(true);
      getStatement(id, { dateFrom, dateTo, includeCorrections: corrections }, cursor, signal)
        .then((s) => {
          setBook(s);
          setRows((prev) => (cursor ? [...prev, ...s.rows] : s.rows));
          setFailed(null);
        })
        .catch((thrown) => {
          if (signal?.aborted) return;
          const e = toApiError(thrown);
          setFailed(e.status === 403 ? 'noAccess' : e.status === 0 ? 'offline' : 'error');
        })
        .finally(() => setLoading(false));
    },
    [id, dateFrom, dateTo, corrections, inverted]
  );
  useEffect(() => {
    const c = new AbortController();
    load(null, c.signal);
    return () => c.abort();
  }, [load]);
  useEffect(() => {
    if (book) markReady('statement');
  }, [book]);

  const body = (() => {
    if (failed === 'noAccess') return <UbEmptyState testID="statement-no-access" icon="shield" tone="muted" title={t('ledger.statement.noAccess.title')} description={t('ledger.statement.noAccess.body')} />;
    if (inverted) return <UbStatusBanner testID="statement-inverted" tone="give" title={t('ledger.statement.range.inverted')} />;
    if (!book && failed)
      return (
        <UbEmptyState
          testID="statement-error"
          icon="wifi"
          tone="give"
          alert
          title={t('ledger.statement.error.title')}
          description={t(failed === 'offline' ? 'common.network.offline' : 'ledger.statement.error.body')}
          action={
            <UbButton testID="statement-retry" fullWidth onPress={() => load(null)}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!book) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    const side = balanceDirection(book.closing);
    const wo = book.writtenOff ? Number(book.writtenOff.debit) + Number(book.writtenOff.credit) : 0;
    return (
      <>
        {book.beforeOpening ? <UbStatusBanner testID="statement-before-opening" tone="warn" title={t('ledger.statement.beforeOpening')} /> : null}
        <UbTiles
          testID="statement-flow"
          tiles={[
            { label: t('ledger.statement.shop.out'), value: formatInr(book.debit), tone: 'give' },
            { label: t('ledger.statement.shop.in'), value: formatInr(book.credit), tone: 'get' },
          ]}
        />
        <UbTiles
          testID="statement-balance"
          tiles={[
            { label: t('ledger.statement.opening'), value: formatInr(unsigned(book.opening)), tone: 'ink' },
            {
              label: t('ledger.statement.closing'),
              value: formatInr(unsigned(book.closing)),
              tone: side === 'receivable' ? 'give' : side === 'payable' ? 'get' : 'ink',
              sub: t(`ledger.statement.label.${side}`),
            },
          ]}
        />
        {wo > 0 ? (
          <UbText testID="statement-written-off" variant="caption" tone="muted">
            {`${t('ledger.entry.writtenOff')} · ${formatInr(String(wo))}`}
          </UbText>
        ) : null}
        {rows.length === 0 ? (
          <UbEmptyState testID="statement-empty" icon="book" tone="muted" title={t('ledger.statement.empty.title')} description={t('ledger.statement.empty.body')} />
        ) : (
          <View>
            {rows.map((row, i) => {
              const titleId = rowTitleId(row);
              const struck = row.status === 'reversed';
              const reason = row.reason && row.reason.trim() !== row.note.trim() ? row.reason : null;
              return (
                <View key={row.id}>
                  <UbListRow
                    testID="statement-row"
                    title={titleId ? t(titleId) : localiseNarration(row.note.trim(), row.sourceNumber, t)}
                    sub={[shortDate(row.entryDate, ''), t('ledger.statement.balanceAfter', { amount: formatInr(unsigned(row.runningBalance)) })].join(' · ')}
                    amount={formatInr(row.amount)}
                    amountWord={t(amountLabelId(row.direction, row.entryType))}
                    tone={row.entryType === 'write_off' ? 'muted' : row.direction === 'debit' ? 'give' : 'get'}
                    first={i === 0}
                    last={i === rows.length - 1 && !struck && !reason}
                  />
                  {struck || reason ? (
                    <View style={styles.badges}>
                      {struck ? <UbBadge label={t('ledger.correction.badge.reversed')} tone="muted" /> : null}
                      {reason ? (
                        <UbText variant="caption" tone="muted" numberOfLines={2} style={styles.flex}>
                          {reason}
                        </UbText>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
        {book.nextCursor ? (
          <UbButton testID="statement-more" variant="outline" fullWidth busy={loading} onPress={() => load(book.nextCursor)}>
            {loading ? t('ledger.statement.loadingMore') : t('ledger.statement.loadMore')}
          </UbButton>
        ) : null}
      </>
    );
  })();

  return (
    <UbScreen
      testID="screen-statement"
      kind="pushed"
      title={book?.partyName ? t('ledger.statement.heading', { name: book.partyName }) : t('ledger.statement.title')}
      back={{ label: t('common.action.back'), onPress: nav.pop, testID: 'statement-back' }}
      // Printing and the CSV are the website's: the phone opens it there, as a bill's print does.
      endIcon={{ icon: 'globe', label: t('ledger.statement.print'), onPress: () => nav.push({ name: 'web', path: `/parties/${id}/statement`, part: t('ledger.statement.print') }), testID: 'statement-print' }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={!!book && loading} onRefresh={() => load(null)} tintColor={BRAND.teal} colors={[BRAND.teal]} />}
      >
        <UbChips<StatementPreset> testID="statement-period" chips={STATEMENT_PRESETS.map((p) => ({ value: p, label: t(`ledger.statement.period.${p}`) }))} selected={preset} onSelect={setPreset} />
        {preset === 'custom' ? (
          <View style={styles.dates}>
            <View style={styles.flex}>
              <UbField testID="statement-from" label={t('ledger.statement.period.from')} placeholder="YYYY-MM-DD" value={from} onChangeText={setFrom} keyboardType="numbers-and-punctuation" maxLength={10} />
            </View>
            <View style={styles.flex}>
              <UbField testID="statement-to" label={t('ledger.statement.period.to')} placeholder="YYYY-MM-DD" value={to} onChangeText={setTo} keyboardType="numbers-and-punctuation" maxLength={10} />
            </View>
          </View>
        ) : null}
        <UbToggleRow testID="statement-corrections" label={t('ledger.statement.showCorrections')} value={corrections} onChange={setCorrections} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  dates: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  badges: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 8 },
});
