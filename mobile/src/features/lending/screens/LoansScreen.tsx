import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useGreeting } from '../../businesses/components/useGreeting';

import { UbBadge, UbButton, UbChips, UbEmptyState, UbFab, UbListRow, UbScreen, UbSearchInput, UbSkeleton } from '../../../design-system';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppSelector } from '../../../store/hooks';
import { BRAND } from '../../../theme';
import { markReady } from '../../../utils/perf';
import { listLoans } from '../api/lendingService';
import { LendingTabs } from '../components/LendingTabs';
import { useLendingNav } from '../navigation';
import type { Loan } from '../types/lending.types';
import { planLine, rupees } from '../view-model/lendingDisplay';

/** Dev's /lending/loans: running or closed, searched by name, mobile or loan number; New loan. */
export function LoansScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useLendingNav();
  const canLend = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role) !== 'accountant';
  const [show, setShow] = useState<'active' | 'closed'>('active');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Loan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => listLoans({ status: show, q: q.trim() }, c.signal).then((r) => { setRows(r); setFailed(false); }, () => !c.signal.aborted && setFailed(true)), q ? 250 : 0);
    return () => { clearTimeout(timer); c.abort(); };
  }, [show, q, nonce]);
  useEffect(() => {
    if (rows) markReady('lending-loans');
  }, [rows]);

  const body = (() => {
    if (!rows && failed) return <UbEmptyState testID="loans-error" icon="wifi" tone="give" alert title={t('lending.loans.error')} description="" action={<UbButton testID="loans-retry" fullWidth onPress={reload}>{t('lending.common.tryAgain')}</UbButton>} />;
    if (!rows) return <UbSkeleton count={5} label={t('lending.common.loading')} />;
    if (!rows.length) return q.trim() ? <UbEmptyState testID="loans-no-match" icon="search" title={t('lending.loans.noMatch')} description="" /> : <UbEmptyState testID="loans-empty" icon="loan" title={t(`lending.loans.none.${show}`)} description="" />;
    return (
      <View>
        {rows.map((l, i) => (
          <UbListRow key={l.id} testID="loan-row" title={`${l.borrower} · ${l.number}`}
            sub={[planLine(l, t), `${t('lending.fig.lent')} ${rupees(l.lent)}`, Number(l.late) > 0 ? `${t('lending.fig.late')} ${rupees(l.late)}` : null].filter(Boolean).join(' · ')}
            amount={rupees(l.left)}
            trailing={l.status === 'closed' ? <UbBadge label={t(l.closeReason === 'written_off' ? 'lending.loan.writtenOffShort' : 'lending.loan.paidUpShort')} /> : Number(l.late) > 0 ? <UbBadge tone="give" label={t('lending.fig.late')} /> : undefined}
            first={i === 0} last={i === rows.length - 1} chevron onPress={() => nav.push({ name: 'loan', id: l.id })} />
        ))}
      </View>
    );
  })();

  const { greeting, sheet } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'profile' }), onBell: () => nav.push({ name: 'notifications' }) });
  return (
    <UbScreen testID="screen-lending-loans"
      account={{ ...greeting, icons: [] }} title={t('lending.loans.title')} footer={<>{sheet}<LendingTabs /></>}
      overlay={canLend ? <UbFab testID="loans-new" label={t('lending.today.newLoan')} aboveTabs onPress={() => nav.push({ name: 'newLoan' })} /> : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbSearchInput testID="loans-search" value={q} onChange={setQ} placeholder={t('lending.loans.search')} clearLabel={t('lending.common.close')} />
        <UbChips<'active' | 'closed'> testID="loans-show" selected={show} onSelect={setShow} chips={[{ value: 'active', label: t('lending.loans.running') }, { value: 'closed', label: t('lending.loans.closed') }]} />
        {body}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 120, gap: 12, flexGrow: 1 },
});
