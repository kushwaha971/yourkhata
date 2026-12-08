import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, RefreshControl, ScrollView, Share, StyleSheet, View } from 'react-native';

import {
  UbActionSheet, UbBadge, UbButton, UbChips, UbEmptyState, UbField, UbPillTabs, UbScreen, UbSearchInput, UbSelectField, UbSheetOption,
  UbSkeleton, UbText, UbToggleRow,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { asFormFile, canPickPhoto, pickPhoto, type PickedPhoto } from '../../../native/media';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours } from '../../../theme';
import { daysBetweenIso, todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { listParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import { newKey } from '../../sales/api/salesService';
import { fillMessage } from '../../settings/screens/MessagesScreen';
import { MakeTagSheet } from './MakeTagSheet';
import {
  ADVANCE_MODES, addKarigar, correctLot, createCustomOrder, finishLotTags, issueGold, listCustomOrders, listKarigars, moveCustomOrder,
  PURITIES, PURITY_SHORT, receiveGold, removeLot, updateCustomOrder, updateKarigar,
  type CustomOrder, type CustomOrderList, type CustomOrderStatus, type CustomOrderValues, type Karigar, type KarigarList, type KarigarLot,
  fileImage,
  uploadOrderPhoto,
} from '../api/jewelService';

const GRAMS = /^\d{0,6}(\.\d{0,3})?$/;
const MONEY = /^\d{0,9}(\.\d{0,2})?$/;
const PCT = /^\d{0,2}(\.\d{0,2})?$/;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const shortDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
const isLive = (o: CustomOrder) => o.status === 'open' || o.status === 'ready';
const grams = (g: string) => String(Number(g));

type Sheet =
  | { kind: 'order'; order: CustomOrder | null }
  | { kind: 'party' }
  | { kind: 'cancel'; order: CustomOrder }
  | { kind: 'karigar'; karigar: Karigar | null }
  | { kind: 'issue' }
  | { kind: 'receive'; lot: KarigarLot }
  | { kind: 'correct'; lot: KarigarLot }
  | { kind: 'remove'; lot: KarigarLot }
  | null;
const BLANK: CustomOrderValues = { partyId: '', partyName: '', what: '', approxWeightG: '', purity: 'gold_22k', deliverOn: '', advance: '', advanceMode: 'cash', fixRate: false, karigarId: '' };

/**
 * Custom orders, dev's `/sales/custom-orders` for a jeweller: the pieces
 * being made with the advance taken, each moved Open → Ready → Delivered or
 * cancelled (its advance stays with the customer), told on WhatsApp in the
 * shop's own words when ready; and below, Karigars — the gold given to each,
 * received back with wastage against the limit allowed, and corrected or
 * removed when it was typed by mistake. Only with the `jewellery` feature.
 */
export function CustomOrdersScreen(): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const today = todayIst();
  const tenant = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId));
  const messages = useAppSelector((s) => s.auth.session?.business?.messages);
  const canWrite = tenant?.role !== 'accountant';
  const shop = tenant?.name ?? '';
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'open' | 'all'>('open');
  const [karigar, setKarigar] = useState('');
  const [data, setData] = useState<CustomOrderList | null>(null);
  const [karigars, setKarigars] = useState<KarigarList | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [form, setForm] = useState<CustomOrderValues>(BLANK);
  const [editing, setEditing] = useState<CustomOrder | null>(null);
  const [find, setFind] = useState('');
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [kForm, setKForm] = useState({ name: '', limit: '', weight: '', purity: 'gold_22k', orderId: '', karigarId: '', received: '', more: false, given: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const key = useRef(newKey());
  const [tagging, setTagging] = useState<KarigarLot | null>(null);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    listKarigars(c.signal).then(setKarigars, () => undefined);
    return () => c.abort();
  }, [nonce]);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => {
      listCustomOrders({ q, scope, karigar }, c.signal).then(
        (next) => {
          setData(next);
          setFailed(false);
        },
        () => !c.signal.aborted && setFailed(true),
      );
    }, q ? 250 : 0);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q, scope, karigar, nonce]);
  useEffect(() => {
    if (data) markReady('custom-orders');
  }, [data]);
  useEffect(() => {
    if (sheet?.kind !== 'party') return;
    const c = new AbortController();
    const timer = setTimeout(() => listParties({ q: find.trim(), type: 'customer', balance: 'all', sort: 'name', page: 1, pageSize: 20 }, c.signal).then((p) => setParties([...p.rows]), () => undefined), 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [find, sheet]);

  const say = (message: string) => dispatch(snackbarShown({ message }));
  /** Runs a write; a field error from the server lands under its field. */
  const run = async (work: () => Promise<unknown>, fields: Record<string, string> = {}): Promise<boolean> => {
    setBusy(true);
    try {
      await work();
      return true;
    } catch (thrown) {
      const e = toApiError(thrown);
      const mapped: Record<string, string> = {};
      for (const [server, local] of Object.entries(fields)) {
        const m = (e.details as Record<string, unknown> | undefined)?.[server];
        if (m) mapped[local] = Array.isArray(m) ? String(m[0]) : String(m);
      }
      setErrors(mapped);
      if (!Object.keys(mapped).length) say(e.status === 0 ? t('common.network.offline') : e.message || t('sales.customOrder.moveFailed'));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const move = async (o: CustomOrder, status: CustomOrderStatus) => {
    await run(() => moveCustomOrder(o.id, status));
    reload();
  };
  const tell = (o: CustomOrder) => {
    const own = messages?.order_ready?.[locale.startsWith('hi') ? 'hi' : 'en'];
    const vars = { name: o.party.name, what: o.what, number: o.number, shop };
    const message = own ? fillMessage(own, vars) : t(o.fixedRate ? 'sales.customOrder.readyMessage' : 'sales.customOrder.readyMessageTodayRate', vars);
    void Share.share({ message });
  };
  const openOrder = (o: CustomOrder | null) => {
    setEditing(o);
    setPhoto(null);
    setErrors({});
    setForm(o ? { ...BLANK, partyId: o.party.id, partyName: o.party.name, what: o.what, approxWeightG: o.approxWeightG ? grams(o.approxWeightG) : '', purity: o.purity, deliverOn: o.deliverOn, karigarId: o.karigarId ?? '' } : BLANK);
    setSheet({ kind: 'order', order: o });
  };
  const saveOrder = async () => {
    const next: Record<string, string> = {};
    if (!form.partyId) next.partyId = t('sales.customOrder.customer');
    if (!form.what.trim()) next.what = t('sales.customOrder.what');
    if (!form.deliverOn) next.deliverOn = t('sales.customOrder.deliverOn');
    setErrors(next);
    if (Object.keys(next).length) return;
    const fields = { party_id: 'partyId', what: 'what', approx_weight_g: 'approxWeightG', purity: 'purity', deliver_on: 'deliverOn', advance: 'advance', karigar_id: 'karigarId' };
    let saved: string | null = null;
    const ok = await run(async () => {
      saved = (editing ? await updateCustomOrder(editing.id, form) : await createCustomOrder({ ...form, advance: form.advance || '0' }, key.current)).id;
    }, fields);
    if (!ok) return;
    // Dev's rule: the order is saved first; a photo that fails is said, and can be added on Edit.
    if (photo && saved) {
      const id: string = saved;
      await uploadOrderPhoto(id, asFormFile(photo)).catch((thrown) => {
        const code = toApiError(thrown).code;
        say(t(code === 'file_too_large' || code === 'unsupported_file_type' || code === 'image_too_large' ? 'sales.customOrder.photoRejected' : 'sales.customOrder.photoFailed'));
      });
    }
    key.current = newKey();
    setSheet(null);
    reload();
  };
  const kSet = (patch: Partial<typeof kForm>) => {
    setKForm((k) => ({ ...k, ...patch }));
    setErrors({});
  };

  const badge = (o: CustomOrder) => {
    if (o.status === 'delivered' || o.status === 'cancelled') return <UbBadge label={t(`sales.customOrder.status.${o.status}`)} />;
    if (o.status === 'ready') return <UbBadge tone="get" label={t('sales.customOrder.status.ready')} />;
    const days = daysBetweenIso(today, o.deliverOn);
    if (days < 0) return <UbBadge tone="give" label={t('sales.customOrder.status.late', { n: -days })} />;
    if (days <= 1) return <UbBadge tone="warn" label={t(days === 0 ? 'sales.customOrder.status.today' : 'sales.customOrder.status.tomorrow')} />;
    if (o.withKarigar)
      return <UbBadge tone="warn" label={o.withKarigar.issued_g ? t('sales.karigar.withBadge', { name: o.withKarigar.name, weight: grams(o.withKarigar.issued_g) }) : t('sales.karigar.withName', { name: o.withKarigar.name })} />;
    return <UbBadge label={t('sales.customOrder.status.open')} />;
  };
  const what = (o: CustomOrder) =>
    [o.what, o.approxWeightG ? `${grams(o.approxWeightG)} g` : null, PURITY_SHORT[o.purity] ?? o.purity, o.fixedRate ? t('sales.customOrder.fixedAt', { rate: rupees(o.fixedRate) }) : null].filter(Boolean).join(' · ');
  const wastage = (k: Karigar) => (k.wastage_pct === null ? null : t(k.over_limit ? 'sales.karigar.over' : 'sales.karigar.within', { pct: k.wastage_pct, limit: grams(k.wastage_limit_pct) }));
  const card = { backgroundColor: colours.surface };
  const rows = data?.rows ?? [];

  const orders = (() => {
    if (!data && failed)
      return <UbEmptyState testID="custom-orders-error" icon="wifi" tone="give" alert title={t('sales.customOrder.loadFailed')} description={t('app.common.errorBody')}
        action={<UbButton testID="custom-orders-retry" fullWidth onPress={reload}>{t('app.common.tryAgain')}</UbButton>} />;
    if (!data) return <UbSkeleton count={3} label={t('sales.customOrder.loading')} />;
    if (!rows.length) return <UbEmptyState testID="custom-orders-empty" icon="bill" title={t('sales.customOrder.empty')} description={t('sales.customOrder.emptyBody')} />;
    return rows.map((o) => (
      <View key={o.id} testID="custom-order-card" style={[styles.card, card]}>
        <View style={styles.head}>
          <View style={styles.grow}>
            <UbText variant="rowTitle">{o.party.name}</UbText>
            <UbText variant="caption" tone="muted">{o.number}</UbText>
          </View>
          {badge(o)}
        </View>
        <UbText variant="body" tone="ink2">{what(o)}</UbText>
        <UbText variant="body">{t('sales.customOrder.cardLine', { due: shortDate(o.deliverOn), advance: rupees(o.advance) })}</UbText>
        {canWrite && isLive(o) ? (
          <View style={styles.actions}>
            <UbButton testID="custom-order-bill" onPress={() => nav.push({ name: 'newBill', partyId: o.party.id, partyName: o.party.name, order: { kind: 'custom', id: o.id, number: o.number } })}>
              {t('sales.customOrder.makeBill')}
            </UbButton>
            <UbButton testID="custom-order-move" variant="outline" onPress={() => void move(o, o.status === 'open' ? 'ready' : 'delivered')}>
              {t(o.status === 'open' ? 'sales.customOrder.markReady' : 'sales.customOrder.markDelivered')}
            </UbButton>
            {o.status === 'ready' ? <UbButton testID="custom-order-tell" variant="outline" onPress={() => tell(o)}>{t('sales.customOrder.tell')}</UbButton> : null}
            <UbButton testID="custom-order-edit" variant="text" onPress={() => openOrder(o)}>{t('sales.karigar.edit')}</UbButton>
            <UbButton testID="custom-order-cancel" variant="text" onPress={() => setSheet({ kind: 'cancel', order: o })}>{t('sales.customOrder.cancel')}</UbButton>
          </View>
        ) : null}
      </View>
    ));
  })();

  const panel = karigars ? (
    <View testID="karigars" style={[styles.card, card]}>
      <View style={styles.head}>
        <View style={styles.grow}>
          <UbText variant="sectionHead">{t('sales.karigar.title')}</UbText>
          <UbText variant="caption" tone="muted">{t('sales.karigar.subtitle')}</UbText>
        </View>
        {canWrite ? <UbButton testID="karigar-add" variant="outline" onPress={() => { kSet({ name: '', limit: '' }); setSheet({ kind: 'karigar', karigar: null }); }}>{t('sales.karigar.add')}</UbButton> : null}
      </View>
      {!karigars.rows.length ? <UbText variant="body" tone="ink2">{t('sales.karigar.empty')}</UbText> : null}
      {karigars.rows.map((k) => (
        <View key={k.id} testID="karigar-row" style={[styles.sub, { borderTopColor: colours.line }]}>
          <View style={styles.head}>
            <UbText variant="rowTitle" style={styles.grow}>{k.name}</UbText>
            {wastage(k) ? <UbBadge tone={k.over_limit ? 'warn' : 'get'} label={wastage(k) ?? ''} /> : null}
            {canWrite ? <UbButton testID="karigar-edit" variant="text" onPress={() => { kSet({ name: k.name, limit: grams(k.wastage_limit_pct) }); setSheet({ kind: 'karigar', karigar: k }); }}>{t('sales.karigar.edit')}</UbButton> : null}
          </View>
          <UbText testID="karigar-figures" variant="body" tone="ink2">{t('sales.karigar.figures', { issued: k.issued_g, received: k.received_g, with: k.with_g })}</UbText>
        </View>
      ))}
      {karigars.open_lots.length ? <UbText variant="rowTitle">{t('sales.karigar.goldOut', { count: karigars.open_lots.length })}</UbText> : null}
      {karigars.open_lots.map((lot) => (
        <View key={lot.id} testID="karigar-lot" style={[styles.sub, { borderTopColor: colours.line }]}>
          <UbText variant="body">{[lot.karigar.name, `${lot.issued_g} g`, PURITY_SHORT[lot.purity] ?? lot.purity, lot.order_number].filter(Boolean).join(' · ')}</UbText>
          {canWrite ? (
            <View style={styles.actions}>
              <UbButton testID="karigar-receive" variant="outline" onPress={() => { kSet({ received: '', more: false }); setSheet({ kind: 'receive', lot }); }}>{t('sales.karigar.receive')}</UbButton>
              <UbButton testID="karigar-lot-correct" variant="text" onPress={() => { kSet({ given: grams(lot.issued_g), purity: lot.purity, received: '' }); setSheet({ kind: 'correct', lot }); }}>{t('sales.karigar.correct')}</UbButton>
            </View>
          ) : null}
        </View>
      ))}
      {karigars.to_tag.map((lot) => (
        <View key={lot.id} testID="karigar-to-tag" style={[styles.sub, { borderTopColor: colours.line }]}>
          <UbText variant="body">{t('sales.karigar.toTag', { name: lot.karigar.name, back: lot.received_g ?? '0', tagged: lot.tagged_g, count: lot.tag_count })}</UbText>
          {canWrite ? (
            <View style={styles.actions}>
              <UbButton testID="karigar-lot-correct" variant="text" onPress={() => { kSet({ given: grams(lot.issued_g), purity: lot.purity, received: lot.received_g ? grams(lot.received_g) : '' }); setSheet({ kind: 'correct', lot }); }}>{t('sales.karigar.correct')}</UbButton>
              <UbButton testID="karigar-make-tag" variant="outline" onPress={() => setTagging(lot)}>{t('sales.karigar.makeTag')}</UbButton>
              <UbButton testID="karigar-tags-done" variant="text" onPress={() => void run(() => finishLotTags(lot.id)).then(reload)}>{t('sales.karigar.tagsDone')}</UbButton>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  ) : null;

  const sheetBody = (() => {
    if (!sheet) return null;
    if (sheet.kind === 'party')
      return (
        <>
          <UbSearchInput testID="custom-order-party-search" value={find} onChange={setFind} placeholder={t('sales.customOrder.customer')} clearLabel={t('moneybook.common.close')} />
          {!parties.length ? <UbText variant="caption" tone="muted" style={styles.pad}>{t('sales.customOrder.noMatch')}</UbText> : null}
          {parties.map((p) => (
            <UbSheetOption key={p.id} testID={`custom-order-party-${p.id}`} label={p.name} selected={form.partyId === p.id}
              onPress={() => { setForm((f) => ({ ...f, partyId: p.id, partyName: p.name })); setErrors((e) => ({ ...e, partyId: '' })); setSheet({ kind: 'order', order: editing }); }} />
          ))}
        </>
      );
    if (sheet.kind === 'order') {
      const set = <K extends keyof CustomOrderValues>(k: K, v: CustomOrderValues[K]) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };
      return (
        <View style={styles.pad}>
          {!editing ? (
            <UbSelectField testID="custom-order-party" label={t('sales.customOrder.customer')} value={form.partyName || undefined} placeholder={t('sales.customOrder.customer')} error={errors.partyId || undefined}
              onPress={() => { setFind(''); setSheet({ kind: 'party' }); }} />
          ) : <UbText variant="rowTitle">{form.partyName}</UbText>}
          <UbField testID="custom-order-what" label={t('sales.customOrder.what')} value={form.what} onChangeText={(x) => set('what', x)} maxLength={120} error={errors.what || undefined} />
          <UbField testID="custom-order-weight" label={t('sales.customOrder.weight')} value={form.approxWeightG} keyboardType="decimal-pad" trailing={<UbText variant="body" tone="muted">g</UbText>}
            onChangeText={(x) => GRAMS.test(x) && set('approxWeightG', x)} error={errors.approxWeightG || undefined} />
          {!editing ? (
            <>
              <UbText variant="fieldLabel" tone="ink2">{t('sales.customOrder.purity')}</UbText>
              <UbChips<string> testID="custom-order-purity" chips={PURITIES.map((p) => ({ value: p, label: PURITY_SHORT[p] ?? p }))} selected={form.purity} onSelect={(p) => set('purity', p)} />
            </>
          ) : null}
          <UbText variant="fieldLabel" tone="ink2">{t('sales.customOrder.deliverOn')}{form.deliverOn ? ` · ${shortDate(form.deliverOn)}` : ''}</UbText>
          <UbPillTabs<string> testID="custom-order-deliver" tabs={[7, 15, 30].map((n) => ({ value: addDays(today, n), label: t('sales.customOrder.inDays', { n }) }))} value={form.deliverOn} onChange={(x) => set('deliverOn', x)} />
          {errors.deliverOn ? <UbText variant="caption" tone="give">{errors.deliverOn}</UbText> : null}
          {!editing ? (
            <>
              <UbField testID="custom-order-advance" label={t('sales.customOrder.advance')} prefix="₹" value={form.advance} keyboardType="decimal-pad" onChangeText={(x) => MONEY.test(x) && set('advance', x)} error={errors.advance || undefined} />
              {Number(form.advance) > 0 ? (
                <>
                  <UbText variant="fieldLabel" tone="ink2">{t('sales.customOrder.paidBy')}</UbText>
                  <UbChips<string> testID="custom-order-mode" chips={ADVANCE_MODES.map((m) => ({ value: m, label: t(`sales.customOrder.mode.${m}`) }))} selected={form.advanceMode} onSelect={(m) => set('advanceMode', m)} />
                  <UbToggleRow testID="custom-order-fix" label={t('sales.customOrder.fixRate')} hint={t('sales.customOrder.fixRateHint')} value={form.fixRate} onChange={(x) => set('fixRate', x)} />
                </>
              ) : null}
            </>
          ) : null}
          {karigars?.rows.length ? (
            <>
              <UbText variant="fieldLabel" tone="ink2">{t('sales.karigar.who')}</UbText>
              <UbChips<string> testID="custom-order-karigar" chips={[{ value: '', label: t('sales.customOrder.noKarigar') }, ...karigars.rows.map((k) => ({ value: k.id, label: k.name }))]} selected={form.karigarId} onSelect={(k) => set('karigarId', k)} />
            </>
          ) : null}
          {canPickPhoto() ? (
            <>
              <UbText variant="fieldLabel" tone="ink2">{t(photo || editing?.photoId ? 'sales.customOrder.photoChange' : 'sales.customOrder.photoAdd')}</UbText>
              <View style={styles.photoRow}>
                {photo ? (
                  <Image testID="custom-order-photo-picked" source={{ uri: photo.uri }} style={[styles.photo, { borderColor: colours.line }]} accessibilityLabel={t('sales.customOrder.photoView')} />
                ) : editing?.photoId ? (
                  <Image testID="custom-order-photo-view" source={fileImage(editing.photoId)} style={[styles.photo, { borderColor: colours.line }]} accessibilityLabel={t('sales.customOrder.photoView')} />
                ) : null}
                <UbButton testID="custom-order-photo-camera" variant="outline" style={styles.grow} onPress={() => void pickPhoto('camera').then((p) => p && setPhoto(p), () => say(t('app.photo.unreadable')))}>{t('app.photo.camera')}</UbButton>
                <UbButton testID="custom-order-photo-library" variant="outline" style={styles.grow} onPress={() => void pickPhoto('library').then((p) => p && setPhoto(p), () => say(t('app.photo.unreadable')))}>{t('app.photo.library')}</UbButton>
              </View>
            </>
          ) : null}
          <UbButton testID="custom-order-save" fullWidth busy={busy} onPress={() => void saveOrder()}>{t('sales.customOrder.save')}</UbButton>
        </View>
      );
    }
    if (sheet.kind === 'cancel')
      return (
        <View style={styles.pad}>
          <UbText variant="body" tone="ink2">{t('sales.customOrder.cancelBody')}</UbText>
          <UbButton testID="custom-order-cancel-confirm" variant="give" fullWidth busy={busy} onPress={() => { setSheet(null); void move(sheet.order, 'cancelled'); }}>{t('sales.customOrder.cancelConfirm')}</UbButton>
          <UbButton variant="text" fullWidth onPress={() => setSheet(null)}>{t('sales.customOrder.cancelKeep')}</UbButton>
        </View>
      );
    if (sheet.kind === 'karigar')
      return (
        <View style={styles.pad}>
          <UbField testID="karigar-name" label={t('sales.karigar.name')} value={kForm.name} onChangeText={(x) => kSet({ name: x })} maxLength={120} error={errors.name || undefined} />
          <UbField testID="karigar-limit" label={t('sales.karigar.limit')} value={kForm.limit} keyboardType="decimal-pad" trailing={<UbText variant="body" tone="muted">%</UbText>}
            onChangeText={(x) => PCT.test(x) && kSet({ limit: x })} error={errors.limit || undefined} />
          <UbButton testID="karigar-save" fullWidth busy={busy}
            onPress={() => {
              if (!kForm.name.trim()) return setErrors({ name: t('sales.karigar.name') });
              const k = sheet.karigar;
              void run(() => (k ? updateKarigar(k.id, { name: kForm.name.trim(), wastage_limit_pct: kForm.limit || '0' }) : addKarigar(kForm.name.trim(), kForm.limit || '0')), { name: 'name', wastage_limit_pct: 'limit' })
                .then((ok) => { if (ok) { setSheet(null); reload(); } });
            }}>
            {sheet.karigar ? t('sales.karigar.correctSave') : t('sales.karigar.add')}
          </UbButton>
        </View>
      );
    if (sheet.kind === 'issue')
      return (
        <View style={styles.pad}>
          <UbText variant="fieldLabel" tone="ink2">{t('sales.karigar.who')}</UbText>
          <UbChips<string> testID="karigar-issue-who" chips={(karigars?.rows ?? []).map((k) => ({ value: k.id, label: k.name }))} selected={kForm.karigarId} onSelect={(x) => kSet({ karigarId: x })} />
          {errors.karigarId ? <UbText variant="caption" tone="give">{errors.karigarId}</UbText> : null}
          <UbField testID="karigar-weight" label={t('sales.karigar.weight')} value={kForm.weight} keyboardType="decimal-pad" trailing={<UbText variant="body" tone="muted">g</UbText>}
            onChangeText={(x) => GRAMS.test(x) && kSet({ weight: x })} error={errors.weight || undefined} />
          <UbText variant="fieldLabel" tone="ink2">{t('sales.customOrder.purity')}</UbText>
          <UbChips<string> testID="karigar-purity" chips={PURITIES.map((p) => ({ value: p, label: PURITY_SHORT[p] ?? p }))} selected={kForm.purity} onSelect={(p) => kSet({ purity: p })} />
          <UbText variant="fieldLabel" tone="ink2">{t('sales.karigar.forOrder')}</UbText>
          <UbChips<string> testID="karigar-order" chips={[{ value: '', label: t('sales.karigar.noOrder') }, ...rows.filter((o) => o.status === 'open').map((o) => ({ value: o.id, label: o.number }))]} selected={kForm.orderId} onSelect={(x) => kSet({ orderId: x })} />
          <UbButton testID="karigar-issue-save" fullWidth busy={busy}
            onPress={() => {
              const next: Record<string, string> = {};
              if (!kForm.karigarId) next.karigarId = t('sales.karigar.who');
              if (!(Number(kForm.weight) > 0)) next.weight = t('sales.karigar.weight');
              setErrors(next);
              if (Object.keys(next).length) return;
              void run(() => issueGold(kForm.karigarId, { weight_g: kForm.weight, purity: kForm.purity, order_id: kForm.orderId || null, client_key: key.current }), { weight_g: 'weight' })
                .then((ok) => { if (ok) { key.current = newKey(); setSheet(null); reload(); } });
            }}>
            {t('sales.karigar.issueSave')}
          </UbButton>
        </View>
      );
    if (sheet.kind === 'receive')
      return (
        <View style={styles.pad}>
          <UbField testID="karigar-received" label={t('sales.karigar.received')} value={kForm.received} keyboardType="decimal-pad" trailing={<UbText variant="body" tone="muted">g</UbText>}
            onChangeText={(x) => GRAMS.test(x) && kSet({ received: x })} error={errors.received || undefined} />
          <UbToggleRow testID="karigar-more" label={t('sales.karigar.moreToCome')} hint={t('sales.karigar.moreToComeHint')} value={kForm.more} onChange={(x) => kSet({ more: x })} />
          <UbButton testID="karigar-receive-save" fullWidth busy={busy}
            onPress={() => {
              if (!(Number(kForm.received) > 0)) return setErrors({ received: t('sales.karigar.received') });
              void run(() => receiveGold(sheet.lot.id, kForm.received, kForm.more), { received_g: 'received' }).then((ok) => { if (ok) { setSheet(null); reload(); } });
            }}>
            {t('sales.karigar.receive')}
          </UbButton>
        </View>
      );
    if (sheet.kind === 'correct')
      return (
        <View style={styles.pad}>
          <UbField testID="karigar-given" label={t('sales.karigar.given')} value={kForm.given} keyboardType="decimal-pad" trailing={<UbText variant="body" tone="muted">g</UbText>}
            onChangeText={(x) => GRAMS.test(x) && kSet({ given: x })} error={errors.given || undefined} />
          {sheet.lot.received_g !== null ? (
            <UbField testID="karigar-correct-received" label={t('sales.karigar.received')} value={kForm.received} keyboardType="decimal-pad" trailing={<UbText variant="body" tone="muted">g</UbText>}
              onChangeText={(x) => GRAMS.test(x) && kSet({ received: x })} error={errors.received || undefined} />
          ) : null}
          <UbChips<string> testID="karigar-correct-purity" chips={PURITIES.map((p) => ({ value: p, label: PURITY_SHORT[p] ?? p }))} selected={kForm.purity} onSelect={(p) => kSet({ purity: p })} />
          <UbButton testID="karigar-correct-save" fullWidth busy={busy}
            onPress={() => void run(() => correctLot(sheet.lot.id, { issued_g: kForm.given, purity: kForm.purity, ...(sheet.lot.received_g !== null ? { received_g: kForm.received } : {}) }), { issued_g: 'given', received_g: 'received' })
              .then((ok) => { if (ok) { setSheet(null); reload(); } })}>
            {t('sales.karigar.correctSave')}
          </UbButton>
          <UbButton testID="karigar-remove" variant="text" fullWidth onPress={() => setSheet({ kind: 'remove', lot: sheet.lot })}>{t('sales.karigar.remove')}</UbButton>
        </View>
      );
    return (
      <View style={styles.pad}>
        <UbText variant="body" tone="ink2">{t('sales.karigar.removeBody', { weight: sheet.lot.issued_g })}</UbText>
        <UbButton testID="karigar-remove-confirm" variant="give" fullWidth busy={busy}
          onPress={() => void run(() => removeLot(sheet.lot.id)).then((ok) => { if (ok) { setSheet(null); reload(); } else say(t('sales.karigar.removeFailed')); })}>
          {t('sales.karigar.remove')}
        </UbButton>
        <UbButton variant="text" fullWidth onPress={() => setSheet(null)}>{t('sales.karigar.removeKeep')}</UbButton>
      </View>
    );
  })();
  const sheetTitle = !sheet ? '' : sheet.kind === 'order' ? (sheet.order ? sheet.order.number : t('sales.customOrder.new')) : sheet.kind === 'party' ? t('sales.customOrder.customer')
    : sheet.kind === 'cancel' ? t('sales.customOrder.cancelTitle') : sheet.kind === 'karigar' ? (sheet.karigar ? t('sales.karigar.edit') : t('sales.karigar.add'))
    : sheet.kind === 'issue' ? t('sales.karigar.issue') : sheet.kind === 'receive' ? t('sales.karigar.receiveTitle', { name: sheet.lot.karigar.name, weight: sheet.lot.issued_g })
    : sheet.kind === 'correct' ? t('sales.karigar.correctTitle', { name: sheet.lot.karigar.name }) : t('sales.karigar.removeTitle');

  return (
    <UbScreen testID="screen-custom-orders" kind="pushed" title={t('sales.customOrder.title')}
      back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'custom-orders-back' }}
      footer={canWrite ? (
        <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
          {karigars?.rows.length ? <UbButton testID="karigar-issue" variant="outline" style={styles.grow} onPress={() => { kSet({ karigarId: karigars.rows[0]?.id ?? '', weight: '', purity: 'gold_22k', orderId: '' }); setSheet({ kind: 'issue' }); }}>{t('sales.karigar.issue')}</UbButton> : null}
          <UbButton testID="custom-order-new" style={styles.grow} onPress={() => openOrder(null)}>{t('sales.customOrder.newShort')}</UbButton>
        </View>
      ) : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={BRAND.teal} colors={[BRAND.teal]} />}>
        <UbText variant="body" tone="ink2">{t('sales.customOrder.subtitle')}</UbText>
        {data ? (
          <UbText testID="custom-order-count" variant="rowTitle">
            {t('sales.customOrder.count', { open: data.open, held: rupees(data.advanceHeld) })}
            {karigars ? ` · ${t('sales.karigar.goldWith', { weight: karigars.gold_with_karigars })}` : ''}
          </UbText>
        ) : null}
        <UbSearchInput testID="custom-orders-search" value={q} onChange={setQ} placeholder={t('sales.customOrder.search')} clearLabel={t('moneybook.common.close')} />
        <UbChips<'open' | 'all'> testID="custom-orders-scope" chips={[{ value: 'open', label: t('sales.customOrder.filter.open') }, { value: 'all', label: t('sales.customOrder.filter.all') }]} selected={scope} onSelect={setScope} />
        {karigars?.rows.length ? (
          <UbChips<string> testID="custom-orders-karigar" chips={[{ value: '', label: t('sales.customOrder.filter.allKarigars') }, ...karigars.rows.map((k) => ({ value: k.id, label: k.name }))]} selected={karigar} onSelect={setKarigar} />
        ) : null}
        {orders}
        {panel}
      </ScrollView>
      <UbActionSheet open={!!sheet} onClose={() => setSheet(null)} title={sheetTitle} closeLabel={t('moneybook.common.close')}>
        {sheetBody}
      </UbActionSheet>
      <MakeTagSheet lot={tagging} onClose={() => setTagging(null)} onMade={reload} />
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  photo: { width: 56, height: 56, borderRadius: 8, borderWidth: 1 },
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  grow: { flex: 1, minWidth: 0 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sub: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 6 },
  pad: { padding: 16, gap: 12 },
  foot: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
