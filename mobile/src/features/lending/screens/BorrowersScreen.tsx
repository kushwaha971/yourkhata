import { useCallback, useEffect, useRef, useState } from 'react';
import type { TextInputRef } from '../../../design-system/UbField';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useGreeting } from '../../businesses/components/useGreeting';

import { UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbFab, UbField, UbListRow, UbScreen, UbSearchInput, UbSkeleton, UbText } from '../../../design-system';
import { canPickContact, pickContact } from '../../../native/media';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { markReady } from '../../../utils/perf';
import { uuid4 } from '../../../utils/uuid';
import { getBorrower, listBorrowers, listRoutes, saveBorrower } from '../api/lendingService';
import { LendingTabs } from '../components/LendingTabs';
import { useLendingNav } from '../navigation';
import type { Borrower, BorrowerDetail, BorrowerValues, Route } from '../types/lending.types';
import { planLine, rupees } from '../view-model/lendingDisplay';

const canWriteOf = (role?: string) => role !== 'accountant';

/** Dev's /lending/borrowers: everyone lent to, with their loans, left and late; Add borrower. */
export function BorrowersScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useLendingNav();
  const canWrite = canWriteOf(useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role));
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Borrower[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [adding, setAdding] = useState(false);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => listBorrowers(q.trim(), c.signal).then((r) => { setRows(r); setFailed(false); }, () => !c.signal.aborted && setFailed(true)), q ? 250 : 0);
    return () => { clearTimeout(timer); c.abort(); };
  }, [q, nonce]);
  useEffect(() => {
    if (rows) markReady('lending-borrowers');
  }, [rows]);
  const body = (() => {
    if (!rows && failed) return <UbEmptyState testID="borrowers-error" icon="wifi" tone="give" alert title={t('lending.borrowers.error')} description="" action={<UbButton testID="borrowers-retry" fullWidth onPress={reload}>{t('lending.common.tryAgain')}</UbButton>} />;
    if (!rows) return <UbSkeleton count={5} label={t('lending.common.loading')} />;
    if (!rows.length) return q.trim() ? <UbEmptyState testID="borrowers-no-match" icon="search" title={t('lending.borrowers.noMatch')} description="" /> : <UbEmptyState testID="borrowers-empty" icon="users" title={t('lending.borrowers.none')} description={t('lending.borrowers.noneBody')} />;
    return (
      <View>
        {rows.map((b, i) => (
          <UbListRow key={b.id} testID="borrower-row" title={b.name} sub={[b.work, b.mobile, t('lending.borrowers.loans', { count: b.loans }), Number(b.late) > 0 ? t('lending.stop.lateAmount', { amount: rupees(b.late) }) : null].filter(Boolean).join(' · ')}
            amount={rupees(b.left)} first={i === 0} last={i === rows.length - 1} chevron onPress={() => nav.push({ name: 'borrower', id: b.id })} />
        ))}
      </View>
    );
  })();
  const { greeting, sheet } = useGreeting({ title: '', onProfile: () => nav.push({ name: 'profile' }), onBell: () => nav.push({ name: 'notifications' }) });
  return (
    <UbScreen testID="screen-lending-borrowers" title={t('lending.borrowers.title')} footer={<>{sheet}<LendingTabs /></>}
      account={{ ...greeting, icons: (canWrite ? { end: [{ icon: 'upload' as const, label: t('lending.borrowers.import'), onPress: () => nav.push({ name: 'import' }), testID: 'borrowers-import' }] } : undefined)?.end ?? [] }}
      overlay={canWrite ? <UbFab testID="borrower-add" label={t('lending.borrower.add')} aboveTabs onPress={() => setAdding(true)} /> : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbSearchInput testID="borrowers-search" value={q} onChange={setQ} placeholder={t('lending.borrowers.search')} clearLabel={t('lending.common.close')} />
        {body}
      </ScrollView>
      {adding ? <BorrowerSheet borrower={null} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); reload(); nav.push({ name: 'borrower', id }); }} /> : null}
    </UbScreen>
  );
}

/** One borrower: what is left and late across their loans, each loan, Edit and New loan. */
export function BorrowerScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const colours = useColours();
  const nav = useLendingNav();
  const today = todayIst();
  const canWrite = canWriteOf(useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role));
  const [b, setB] = useState<BorrowerDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [editing, setEditing] = useState(false);
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  useEffect(() => {
    const c = new AbortController();
    getBorrower(id, c.signal).then((r) => { setB(r); setFailed(false); }, () => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [id, nonce]);
  useEffect(() => {
    if (b) markReady('lending-borrower');
  }, [b]);
  void today;
  return (
    <UbScreen testID="screen-lending-borrower" kind="pushed" title={b?.name ?? t('lending.borrowers.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'borrower-back' }}
      footer={b && canWrite ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="borrower-edit" variant="outline" style={styles.grow} onPress={() => setEditing(true)}>{t('lending.borrower.edit')}</UbButton>
          <UbButton testID="borrower-new-loan" style={styles.grow} onPress={() => nav.push({ name: 'newLoan', borrowerId: b.id })}>{t('lending.today.newLoan')}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        {!b && failed ? <UbEmptyState testID="borrower-error" icon="wifi" tone="give" alert title={t('lending.borrower.error')} description="" action={<UbButton testID="borrower-retry" fullWidth onPress={reload}>{t('lending.common.tryAgain')}</UbButton>} /> : null}
        {!b && !failed ? <UbSkeleton count={4} label={t('lending.common.loading')} /> : null}
        {b ? (
          <>
            <UbText variant="body" tone="ink2">{[b.work, b.mobile, b.route].filter(Boolean).join(' · ')}</UbText>
            <View style={[styles.card, { backgroundColor: colours.surface }]}>
              <View style={styles.grow}>
                <UbText variant="caption" tone="muted">{t('lending.fig.left')}</UbText>
                <UbText testID="borrower-left" variant="sectionHead">{rupees(b.left)}</UbText>
                <UbText variant="caption" tone="muted">{t('lending.borrowers.loans', { count: b.loans })}</UbText>
              </View>
              <View style={styles.grow}>
                <UbText variant="caption" tone="muted">{t('lending.fig.late')}</UbText>
                <UbText testID="borrower-late" variant="sectionHead" tone={Number(b.late) > 0 ? 'give' : undefined}>{rupees(b.late)}</UbText>
              </View>
            </View>
            {!b.allLoans.length ? <UbText variant="body" tone="ink2">{t('lending.borrower.noLoans')}</UbText> : (
              <View>
                {b.allLoans.map((l, i) => (
                  <UbListRow key={l.id} testID="borrower-loan" title={l.number} sub={planLine(l, t)}
                    amount={l.status === 'closed' ? undefined : rupees(l.left)}
                    trailing={l.status === 'closed' ? <UbBadge label={t('lending.loan.paidUpShort')} /> : Number(l.late) > 0 ? <UbBadge tone="give" label={t('lending.fig.late')} /> : undefined}
                    first={i === 0} last={i === b.allLoans.length - 1} chevron onPress={() => nav.push({ name: 'loan', id: l.id })} />
                ))}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>
      {editing && b ? <BorrowerSheet borrower={b} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} /> : null}
    </UbScreen>
  );
}

/** Dev's BorrowerDrawer: name, mobile (for reminders and receipts), work and route. */
export function BorrowerSheet({ borrower, onClose, onSaved }: Readonly<{ borrower: Borrower | null; onClose: () => void; onSaved: (id: string) => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [v, setV] = useState<BorrowerValues>({ name: borrower?.name ?? '', mobile: borrower?.mobile ?? '', work: borrower?.work ?? '', routeId: borrower?.routeId ?? '' });
  const [routes, setRoutes] = useState<Route[]>([]);
  const [errors, setErrors] = useState<Partial<Record<keyof BorrowerValues, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(uuid4());
  // ✓ walks name → mobile → work, as on the other forms.
  const mobileRef = useRef<TextInputRef>(null);
  const workRef = useRef<TextInputRef>(null);
  useEffect(() => {
    const c = new AbortController();
    listRoutes(c.signal).then((r) => setRoutes(r.filter((x) => x.active)), () => undefined);
    return () => c.abort();
  }, []);
  const set = (k: keyof BorrowerValues, x: string) => { setV((o) => ({ ...o, [k]: x })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const save = async () => {
    setBusy(true);
    setFormError(null);
    try {
      const r = await saveBorrower(v, borrower?.id ?? null, key.current);
      key.current = uuid4();
      dispatch(snackbarShown({ message: t('lending.borrower.saved', { name: r.name }) }));
      onSaved(r.id);
    } catch (thrown) {
      const e = toApiError(thrown);
      const d = (e.details ?? {}) as Record<string, string[]>;
      if (d.name?.[0] || d.mobile?.[0] || d.work?.[0]) setErrors({ name: d.name?.[0], mobile: d.mobile?.[0], work: d.work?.[0] });
      else setFormError(e.status === 0 ? t('common.network.offline') : e.message || t('lending.borrower.saveError'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <UbActionSheet open onClose={onClose} title={borrower ? t('lending.borrower.edit') : t('lending.borrower.add')} closeLabel={t('lending.common.close')}
      footer={<UbButton testID="borrower-save" fullWidth busy={busy} disabled={!v.name.trim()} onPress={() => void save()}>{t('lending.common.save')}</UbButton>}>
      <View style={styles.pad}>
        {!borrower && canPickContact() ? (
          <UbButton testID="borrower-from-contacts" variant="outline" fullWidth
            onPress={() => void pickContact().then((c) => { if (!c) return; setV((o) => ({ ...o, name: c.name || o.name, mobile: c.mobile })); setErrors({}); })}>
            {t('lending.borrower.fromContacts')}
          </UbButton>
        ) : null}
        <UbField testID="borrower-name" label={t('lending.borrower.name')} value={v.name} maxLength={80} onChangeText={(x) => set('name', x)} error={errors.name} returnKeyType="next" blurOnSubmit={false} onSubmitEditing={() => mobileRef.current?.focus()} />
        <UbField ref={mobileRef} returnKeyType="next" blurOnSubmit={false} onSubmitEditing={() => workRef.current?.focus()} testID="borrower-mobile" label={t('lending.borrower.mobile')} hint={t('lending.borrower.mobileHint')} prefix="+91" value={v.mobile} keyboardType="phone-pad" maxLength={10}
          onChangeText={(x) => /^\d{0,10}$/.test(x) && set('mobile', x)} error={errors.mobile} />
        <UbField ref={workRef} returnKeyType="done" testID="borrower-work" label={`${t('lending.borrower.work')} (${t('lending.common.optional')})`} placeholder={t('lending.borrower.workHint')} value={v.work} maxLength={80} onChangeText={(x) => set('work', x)} error={errors.work} />
        {routes.length ? (
          <>
            <UbText variant="fieldLabel" tone="ink2">{t('lending.newLoan.route')}</UbText>
            <UbChips<string> testID="borrower-route" selected={v.routeId} onSelect={(x) => set('routeId', x)} chips={[{ value: '', label: t('lending.newLoan.noRoute') }, ...routes.map((r) => ({ value: r.id, label: r.name }))]} />
          </>
        ) : null}
        {formError ? <UbText testID="borrower-form-error" variant="caption" tone="give">{formError}</UbText> : null}
      </View>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 120, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, flexDirection: 'row', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  pad: { padding: 16, gap: 12 },
  foot: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
