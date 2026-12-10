import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbActionSheet, UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbPillTabs, UbScreen, UbSearchInput, UbSelectField, UbSheetOption, UbSkeleton, UbText } from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { uuid4 } from '../../../utils/uuid';
import { createLoan, listBorrowers, listRoutes, previewLoan } from '../api/lendingService';
import { useLendingNav } from '../navigation';
import type { Borrower, Frequency, LoanPreview, NewLoanValues, Route } from '../types/lending.types';
import { rupees, shortDate } from '../view-model/lendingDisplay';

/** Dev's PLANS: the plans a lender gives most, and Other. */
const PLANS: readonly { key: string; frequency: Frequency; count: number }[] = [
  { key: 'daily-40', frequency: 'daily', count: 40 }, { key: 'daily-60', frequency: 'daily', count: 60 }, { key: 'daily-100', frequency: 'daily', count: 100 },
  { key: 'weekly-10', frequency: 'weekly', count: 10 }, { key: 'weekly-12', frequency: 'weekly', count: 12 }, { key: 'weekly-25', frequency: 'weekly', count: 25 },
  { key: 'monthly-6', frequency: 'monthly', count: 6 }, { key: 'monthly-12', frequency: 'monthly', count: 12 },
];
const MONEY = /^\d{0,9}(\.\d{0,2})?$/;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * New loan, dev's /lending/loans/new: the borrower, amount lent, a plan
 * (daily 40 days and so on, or other), each collection's amount, the start
 * day, the route and any charges taken at the start. The server's preview —
 * to collect, given in hand, the last day and the collections — shows before
 * Save, so the lender sees the schedule they are agreeing to.
 */
export function NewLoanScreen({ borrowerId }: Readonly<{ borrowerId?: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useLendingNav();
  const today = todayIst();
  const [borrowers, setBorrowers] = useState<Borrower[] | null>(null);
  const [routes, setRoutes] = useState<Route[]>([]);
  const [failed, setFailed] = useState(false);
  const [v, setV] = useState<NewLoanValues>({ borrowerId: borrowerId ?? '', lent: '', frequency: 'daily', count: '40', each: '', startsOn: addDays(today, 1), routeId: '', charges: '' });
  const [plan, setPlan] = useState('daily-40');
  const [preview, setPreview] = useState<LoanPreview | null>(null);
  const [picking, setPicking] = useState(false);
  const [find, setFind] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  useEffect(() => {
    const c = new AbortController();
    Promise.all([listBorrowers('', c.signal), listRoutes(c.signal)]).then(([b, r]) => { setBorrowers(b); setRoutes(r.filter((x) => x.active)); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, []);
  const ready = !!v.borrowerId && Number(v.lent) > 0 && Number(v.each) > 0 && Number(v.count) > 0;
  useEffect(() => {
    if (!ready) return setPreview(null);
    const c = new AbortController();
    const timer = setTimeout(() => previewLoan(v, c.signal).then(setPreview, () => setPreview(null)), 300);
    return () => { clearTimeout(timer); c.abort(); };
  }, [ready, v]);
  const set = <K extends keyof NewLoanValues>(k: K, x: NewLoanValues[K]) => { setV((o) => ({ ...o, [k]: x })); setError(null); };
  const who = borrowers?.find((b) => b.id === v.borrowerId);
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const made = await createLoan(v, key.current);
      key.current = uuid4();
      dispatch(snackbarShown({ message: t('lending.newLoan.saved', { number: made.number, name: made.borrower }) }));
      nav.replace({ name: 'loan', id: made.id });
    } catch (thrown) {
      const e = toApiError(thrown);
      const d = (e.details ?? {}) as Record<string, string[]>;
      setError(Object.values(d)[0]?.[0] ?? (e.status === 0 ? t('common.network.offline') : e.message || t('lending.newLoan.error')));
    } finally {
      setBusy(false);
    }
  };

  const body = (() => {
    if (!borrowers && failed) return <UbEmptyState testID="new-loan-error" icon="wifi" tone="give" alert title={t('lending.newLoan.loadError')} description="" />;
    if (!borrowers) return <UbSkeleton count={5} label={t('lending.common.loading')} />;
    return (
      <>
        <UbSelectField testID="new-loan-borrower" label={t('lending.newLoan.borrower')} value={who?.name} placeholder={t('lending.newLoan.chooseBorrower')}
          hint={who ? (who.loans ? t('lending.newLoan.running', { count: who.loans }) : t('lending.newLoan.noneRunning')) : undefined} onPress={() => { setFind(''); setPicking(true); }} />
        <UbField testID="new-loan-lent" label={t('lending.newLoan.lent')} prefix="₹" value={v.lent} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && set('lent', x)} />
        <UbText variant="fieldLabel" tone="ink2">{t('lending.newLoan.plan')}</UbText>
        <UbChips<string> testID="new-loan-plan" selected={plan} onSelect={(k) => {
          setPlan(k);
          const p = PLANS.find((x) => x.key === k);
          if (p) setV((o) => ({ ...o, frequency: p.frequency, count: String(p.count) }));
        }} chips={[...PLANS.map((p) => ({ value: p.key, label: t(`lending.plan.${p.frequency}`, { count: p.count }) })), { value: 'other', label: t('lending.newLoan.otherPlan') }]} />
        {plan === 'other' ? (
          <>
            <UbChips<Frequency> testID="new-loan-often" selected={v.frequency} onSelect={(f) => set('frequency', f)} chips={(['daily', 'weekly', 'monthly'] as const).map((f) => ({ value: f, label: t(`lending.newLoan.each.${f}`) }))} />
            <UbField testID="new-loan-count" label={t('lending.newLoan.count')} value={v.count} keyboardType="number-pad" maxLength={3} onChangeText={(x) => /^\d{0,3}$/.test(x) && set('count', x)} />
          </>
        ) : null}
        <UbField testID="new-loan-each" label={t(`lending.newLoan.each.${v.frequency}`)} prefix="₹" value={v.each} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && set('each', x)} />
        <UbText variant="fieldLabel" tone="ink2">{t('lending.newLoan.starts')}</UbText>
        <UbPillTabs<string> testID="new-loan-starts" tabs={[0, 1, 2, 7].map((n) => ({ value: addDays(today, n), label: shortDate(addDays(today, n), today) }))} value={v.startsOn} onChange={(x) => set('startsOn', x)} />
        {routes.length ? (
          <>
            <UbText variant="fieldLabel" tone="ink2">{t('lending.newLoan.route')}</UbText>
            <UbChips<string> testID="new-loan-route" selected={v.routeId} onSelect={(x) => set('routeId', x)} chips={[{ value: '', label: t('lending.newLoan.noRoute') }, ...routes.map((r) => ({ value: r.id, label: r.name }))]} />
          </>
        ) : null}
        <UbField testID="new-loan-charges" label={`${t('lending.newLoan.charges')} (${t('lending.common.optional')})`} hint={t('lending.newLoan.chargesHint')} prefix="₹" value={v.charges} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && set('charges', x)} />
        <View testID="new-loan-preview" style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="rowTitle">{t('lending.newLoan.preview')}</UbText>
          {!preview ? <UbText variant="caption" tone="muted">{t('lending.newLoan.previewHint')}</UbText> : (
            <>
              <UbListRow title={t('lending.newLoan.toCollect')} amount={rupees(preview.toCollect)} first />
              {/* Always drawn, ₹0 included, as on the website: the gap between "to collect" and "in hand" is explained either way. */}
              <UbListRow testID="new-loan-charges-line" title={t('lending.newLoan.chargesAtStart')} amount={rupees(Number(v.charges) > 0 ? v.charges : '0')} />
              <UbListRow title={t('lending.newLoan.inHand')} amount={rupees(preview.inHand)} />
              <UbListRow title={t('lending.newLoan.lastDay')} amount={shortDate(preview.lastDay, today)} last />
              {/* The website's rule line: "40 collections of ₹300. Sundays skipped." */}
              <UbText testID="new-loan-rule" variant="caption" tone="muted">{t(v.frequency === 'daily' ? 'lending.newLoan.ruleDaily' : 'lending.newLoan.rule', { count: preview.schedule.length, amount: rupees(v.each) })}</UbText>
            </>
          )}
        </View>
        {error ? <UbText testID="new-loan-form-error" variant="caption" tone="give">{error}</UbText> : null}
      </>
    );
  })();

  return (
    <UbScreen testID="screen-lending-new-loan" kind="form" title={t('lending.newLoan.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'new-loan-back' }}
      footer={(
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="new-loan-save" fullWidth busy={busy} disabled={!ready || !preview} onPress={() => void save()}>{t('lending.newLoan.save')}</UbButton>
        </View>
      )}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbText variant="body" tone="ink2">{who?.name ?? t('lending.newLoan.subtitle')}</UbText>
        {body}
      </ScrollView>
      <UbActionSheet open={picking} onClose={() => setPicking(false)} title={t('lending.newLoan.chooseBorrower')} closeLabel={t('lending.common.close')}>
        <UbSearchInput testID="new-loan-find" value={find} onChange={setFind} placeholder={t('lending.borrowers.search')} clearLabel={t('lending.common.close')} />
        {(borrowers ?? []).filter((b) => !find.trim() || `${b.name} ${b.mobile} ${b.work}`.toLowerCase().includes(find.trim().toLowerCase())).map((b) => (
          <UbSheetOption key={b.id} testID={`new-loan-borrower-${b.id}`} label={b.name} selected={v.borrowerId === b.id} onPress={() => { set('borrowerId', b.id); setPicking(false); }} />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 4 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
