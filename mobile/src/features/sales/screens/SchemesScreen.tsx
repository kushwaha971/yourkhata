import { useCallback, useEffect, useRef, useState } from 'react';
import type { TextInputRef } from '../../../design-system/UbField';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbPillTabs, UbScreen, UbSearchInput, UbSelectField, UbSheetOption, UbSkeleton, UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { uuid4 } from '../../../utils/uuid';
import { searchItems } from '../api/salesService';
import { createScheme, listSchemes, setSchemeActive, type SchemeList, type SchemeRow, type SchemeRuleKind } from '../api/schemeService';
import type { SellItem } from '../types';

const NUM = /^\d{0,7}(\.\d{0,2})?$/;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** "5 Jan": a chip has no room for the year a date in the next year would add ("5 Jan 20…", 6 Dec). */
const dayMonth = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const qty = (raw: string | null | undefined) => (raw ? String(Number(raw)) : '');
type Sheet = { kind: 'scheme'; scheme: SchemeRow } | { kind: 'new' } | { kind: 'item' } | { kind: 'claims' } | null;
type Form = { code: string; company: string; rule: SchemeRuleKind; item: { id: string; name: string } | null; buy: string; free: string; amount: string; minBill: string; till: string };

/**
 * Schemes, dev's `/sales/schemes` for a business with `schemes` (wholesale,
 * distribution): a company's offer — free goods, ₹ off each, or % off a big
 * bill — added once and applied on every bill till its last day. Running or
 * all, each with what it has given; Claims says what to ask each company
 * for. A scheme can be stopped and started again.
 */
export function SchemesScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const today = todayIst();
  const canWrite = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.role) !== 'accountant';
  const [q, setQ] = useState('');
  const [show, setShow] = useState<'running' | 'all'>('running');
  const [list, setList] = useState<SchemeList | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const blank = (): Form => ({ code: '', company: '', rule: 'free', item: null, buy: '', free: '1', amount: '', minBill: '', till: addDays(today, 30) });
  const [f, setF] = useState<Form>(blank);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [find, setFind] = useState('');
  const [items, setItems] = useState<SellItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const key = useRef(uuid4());
  // ✓ on the name moves to the company, as on the repair job card.
  const companyRef = useRef<TextInputRef>(null);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => listSchemes(q.trim(), c.signal).then((d) => { setList(d); setFailed(false); }, () => !c.signal.aborted && setFailed(true)), q ? 300 : 0);
    return () => { clearTimeout(timer); c.abort(); };
  }, [q, nonce]);
  useEffect(() => {
    if (list) markReady('schemes');
  }, [list]);
  useEffect(() => {
    if (sheet?.kind !== 'item') return;
    const c = new AbortController();
    const timer = setTimeout(() => searchItems(find.trim(), c.signal).then(setItems, () => undefined), 250);
    return () => { clearTimeout(timer); c.abort(); };
  }, [find, sheet]);

  const ruleText = (s: Pick<SchemeRow, 'rule' | 'buy_qty' | 'free_qty' | 'amount' | 'min_bill'>) =>
    s.rule === 'free' ? t('sales.scheme.ruleFree', { buy: qty(s.buy_qty), free: qty(s.free_qty) })
      : s.rule === 'per_unit' ? t('sales.scheme.rulePerUnit', { amount: rupees(s.amount ?? '0') })
      : t('sales.scheme.rulePercent', { pct: qty(s.amount), amount: rupees(s.min_bill ?? '0') });
  const given = (s: SchemeRow) => (s.rule === 'free' ? t('sales.scheme.givenFree', { qty: String(Number(s.free_given)), unit: s.item?.unit ?? '' }) : t('sales.scheme.givenOff', { amount: rupees(s.off_given) }));
  const badge = (s: SchemeRow) => <UbBadge tone={s.status === 'running' ? 'get' : s.status === 'waiting' ? 'warn' : 'muted'} label={t(`sales.scheme.status.${s.status}`)} />;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setF((o) => ({ ...o, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined })); };
  const say = (message: string) => dispatch(snackbarShown({ message }));

  const save = async () => {
    const next: Partial<Record<keyof Form, string>> = {};
    if (!f.code.trim()) next.code = t('sales.scheme.needCode');
    if (!f.company.trim()) next.company = t('sales.scheme.needCompany');
    if (f.rule !== 'percent' && !f.item) next.item = t('sales.scheme.needItem');
    if (f.rule === 'free' && !(Number(f.buy) > 0)) next.buy = t('sales.scheme.needNumber');
    if (f.rule === 'free' && !(Number(f.free) > 0)) next.free = t('sales.scheme.needNumber');
    if (f.rule !== 'free' && !(Number(f.amount) > 0)) next.amount = t('sales.scheme.needNumber');
    if (f.rule === 'percent' && !(Number(f.minBill) > 0)) next.minBill = t('sales.scheme.needNumber');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      const made = await createScheme({
        client_key: key.current, code: f.code.trim(), company: f.company.trim(), rule: f.rule, item_id: f.item?.id ?? null, valid_from: today, valid_till: f.till,
        ...(f.rule === 'free' ? { buy_qty: f.buy, free_qty: f.free } : { amount: f.amount }), ...(f.rule === 'percent' ? { min_bill: f.minBill } : {}),
      });
      key.current = uuid4();
      setSheet(null);
      say(t('sales.scheme.saved', { code: made.code }));
      reload();
    } catch (thrown) {
      const e = toApiError(thrown);
      const d = (e.details ?? {}) as Record<string, string[]>;
      const mapped: Partial<Record<keyof Form, string>> = { code: d.code?.[0], company: d.company?.[0], item: d.item_id?.[0], buy: d.buy_qty?.[0], free: d.free_qty?.[0], amount: d.amount?.[0], minBill: d.min_bill?.[0], till: d.valid_till?.[0] };
      if (Object.values(mapped).some(Boolean)) setErrors(mapped);
      else setFormError(e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody'));
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (s: SchemeRow) => {
    setSheet(null);
    try {
      await setSchemeActive(s.id, !s.active);
    } catch (thrown) {
      const e = toApiError(thrown);
      say(e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody'));
    } finally {
      reload();
    }
  };

  const rows = (list?.schemes ?? []).filter((s) => show === 'all' || s.status === 'running' || s.status === 'waiting');
  const body = (() => {
    if (!list && failed) return <UbEmptyState testID="schemes-error" icon="wifi" tone="give" alert title={t('sales.scheme.error')} description="" action={<UbButton testID="schemes-retry" fullWidth onPress={reload}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!list) return <UbSkeleton count={4} label={t('sales.scheme.loading')} />;
    if (!rows.length)
      return q.trim() || (show === 'running' && list.schemes.length) ? <UbEmptyState testID="schemes-no-match" icon="search" title={t('sales.scheme.noMatch')} description="" />
        : <UbEmptyState testID="schemes-empty" icon="star" title={t('sales.scheme.empty.title')} description={t('sales.scheme.empty.body')} />;
    return (
      <View>
        {rows.map((s, i) => (
          <UbListRow key={s.id} testID="scheme-row" title={`${s.code} · ${s.company}`}
            sub={[[ruleText(s), s.item?.name].filter(Boolean).join(' · '), t('sales.scheme.till', { date: shortDate(s.valid_till, today) }), given(s)].join(' · ')}
            trailing={badge(s)} first={i === 0} last={i === rows.length - 1} chevron onPress={() => setSheet({ kind: 'scheme', scheme: s })} />
        ))}
      </View>
    );
  })();

  const sheetBody = (() => {
    if (!sheet) return null;
    if (sheet.kind === 'scheme') {
      const s = sheet.scheme;
      return (
        <View style={styles.pad}>
          <UbText variant="body">{[ruleText(s), s.item?.name].filter(Boolean).join(' · ')}</UbText>
          <UbText variant="body" tone="ink2">{t('sales.scheme.fromTill', { from: shortDate(s.valid_from, today), till: shortDate(s.valid_till, today) })}</UbText>
          <UbText variant="body" tone="ink2">{given(s)} · {t('sales.scheme.toClaim', { amount: rupees(s.claim) })}</UbText>
          {canWrite && s.status !== 'ended' ? (
            <UbButton testID="scheme-toggle" variant={s.active ? 'outlineGive' : 'primary'} fullWidth onPress={() => void toggle(s)}>{s.active ? t('sales.scheme.stop') : t('sales.scheme.restart')}</UbButton>
          ) : null}
        </View>
      );
    }
    if (sheet.kind === 'claims')
      return (
        <View style={styles.pad}>
          {!list?.claims.length ? <UbText variant="body" tone="ink2">{t('sales.scheme.noClaims')}</UbText> : list.claims.map((c) => (
            <View key={c.company} style={styles.pair}>
              <UbText variant="body" style={styles.grow}>{c.company}</UbText>
              <UbText testID="scheme-claim" variant="rowTitle">{rupees(c.claim)}</UbText>
            </View>
          ))}
          <UbText variant="caption" tone="muted">{t('sales.scheme.claimsNote')}</UbText>
        </View>
      );
    if (sheet.kind === 'item')
      return (
        <>
          <UbSearchInput testID="scheme-find" value={find} onChange={setFind} placeholder={t('sales.scheme.findItem')} clearLabel={t('moneybook.common.close')} />
          {items.map((it) => <UbSheetOption key={it.id} testID={`scheme-item-${it.id}`} label={it.name} selected={f.item?.id === it.id} onPress={() => { set('item', { id: it.id, name: it.name }); setSheet({ kind: 'new' }); }} />)}
        </>
      );
    return (
      <View style={styles.pad}>
        <UbField testID="scheme-code" label={t('sales.scheme.code')} hint={t('sales.scheme.codeHint')} value={f.code} autoCapitalize="characters" maxLength={40} onChangeText={(x) => set('code', x)} error={errors.code} returnKeyType="next" blurOnSubmit={false} onSubmitEditing={() => companyRef.current?.focus()} />
        <UbField ref={companyRef} returnKeyType="done" testID="scheme-company" label={t('sales.scheme.company')} value={f.company} maxLength={80} onChangeText={(x) => set('company', x)} error={errors.company} />
        <UbText variant="fieldLabel" tone="ink2">{t('sales.scheme.gives')}</UbText>
        <UbChips<SchemeRuleKind> testID="scheme-rule" chips={[{ value: 'free', label: t('sales.scheme.kindFree') }, { value: 'per_unit', label: t('sales.scheme.kindPerUnit') }, { value: 'percent', label: t('sales.scheme.kindPercent') }]} selected={f.rule} onSelect={(r) => set('rule', r)} />
        <UbSelectField testID="scheme-item" label={f.rule === 'percent' ? t('sales.scheme.itemOptional') : t('sales.scheme.item')} value={f.item?.name} placeholder={t('sales.scheme.findItem')} error={errors.item}
          onPress={() => { setFind(''); setSheet({ kind: 'item' }); }} />
        {f.rule === 'free' ? (
          <View style={styles.pair}>
            <View style={styles.grow}><UbField testID="scheme-buy" label={t('sales.scheme.buy')} value={f.buy} keyboardType="decimal-pad" onChangeText={(x) => NUM.test(x) && set('buy', x)} error={errors.buy} /></View>
            <View style={styles.grow}><UbField testID="scheme-free" label={t('sales.scheme.getFree')} value={f.free} keyboardType="decimal-pad" onChangeText={(x) => NUM.test(x) && set('free', x)} error={errors.free} /></View>
          </View>
        ) : (
          <UbField testID="scheme-amount" label={f.rule === 'per_unit' ? t('sales.scheme.offEach') : t('sales.scheme.percent')} value={f.amount} keyboardType="decimal-pad" onChangeText={(x) => NUM.test(x) && set('amount', x)} error={errors.amount} />
        )}
        {f.rule === 'percent' ? <UbField testID="scheme-min-bill" label={t('sales.scheme.minBill')} prefix="₹" value={f.minBill} keyboardType="decimal-pad" onChangeText={(x) => NUM.test(x) && set('minBill', x)} error={errors.minBill} /> : null}
        <UbText variant="fieldLabel" tone="ink2">{t('sales.scheme.validTill')} · {shortDate(f.till, today)}</UbText>
        <UbPillTabs<string> testID="scheme-till" tabs={[7, 15, 30, 60].map((n) => ({ value: addDays(today, n), label: dayMonth(addDays(today, n)) }))} value={f.till} onChange={(x) => set('till', x)} />
        {errors.till ? <UbText variant="caption" tone="give">{errors.till}</UbText> : null}
        <UbText variant="caption" tone="muted">{t('sales.scheme.drawerNote')}</UbText>
        {formError ? <UbText testID="scheme-form-error" variant="caption" tone="give" accessibilityLiveRegion="polite">{formError}</UbText> : null}
        <UbButton testID="scheme-save" fullWidth busy={busy} onPress={() => void save()}>{t('sales.scheme.save')}</UbButton>
      </View>
    );
  })();
  const sheetTitle = !sheet ? '' : sheet.kind === 'scheme' ? `${sheet.scheme.code} · ${sheet.scheme.company}` : sheet.kind === 'claims' ? t('sales.scheme.claimsTitle') : sheet.kind === 'item' ? t('sales.scheme.findItem') : t('sales.scheme.new');

  return (
    <UbScreen testID="screen-schemes" kind="pushed" title={t('sales.scheme.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'schemes-back' }}
      footer={(
        <View style={[styles.foot, styles.pair, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          <UbButton testID="schemes-claims" variant="outline" style={styles.grow} onPress={() => setSheet({ kind: 'claims' })}>{t('sales.scheme.claims')}</UbButton>
          {canWrite ? <UbButton testID="scheme-new" style={styles.grow} onPress={() => { setF(blank()); setErrors({}); setSheet({ kind: 'new' }); }}>{t('sales.scheme.new')}</UbButton> : null}
        </View>
      )}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('sales.scheme.subtitle')}</UbText>
        <UbSearchInput testID="schemes-search" value={q} onChange={setQ} placeholder={t('sales.scheme.search')} clearLabel={t('moneybook.common.close')} />
        <UbChips<'running' | 'all'> testID="schemes-show" chips={[{ value: 'running', label: t('sales.scheme.showRunning') }, { value: 'all', label: t('sales.scheme.showAll') }]} selected={show} onSelect={setShow} />
        {body}
        <UbText variant="caption" tone="muted">{t('sales.scheme.note')}</UbText>
      </ScrollView>
      <UbActionSheet open={!!sheet} onClose={() => setSheet(null)} title={sheetTitle} closeLabel={t('moneybook.common.close')}>{sheetBody}</UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  pad: { padding: 16, gap: 12 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
