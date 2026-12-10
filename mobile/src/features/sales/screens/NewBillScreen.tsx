import { useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbAvatar,
  UbButton,
  UbIcon,
  UbListRow,
  UbPillTabs,
  UbQtyDock,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbField,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useScanButton } from '../../../hooks/useScanButton';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { fieldEdge } from '../../../design-system/fieldEdge';
import { longDay, todayIst } from '../../../utils/dates';
import { formatInr, rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { searchParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import { createFlowDraft, FLOW_NS, FLOW_PATH, getFlow, type FlowKind } from '../../flows/api/flowService';
import { getBill, issueDraftBill, newKey, SALES_PATHS, searchItems, updateDraft } from '../api/salesService';
import { runningSchemes, type SchemeRow } from '../api/schemeService';
import { createBill } from '../redux/salesSlice';
import type { DraftLine, SellItem, BillOrder, BillVehicle } from '../types';
import { itemsTotal, qtyText } from '../view-model/billDisplay';
import { applySchemes, discountPaise, nearestOffer, type SchemeLineInput, type SchemeRule } from '../view-model/schemes';

type Party = { readonly id: string; readonly name: string } | null;

/**
 * A new bill, as the v2 design draws it (screen 24): who it is for (a party,
 * or a walk-in), the item search, the lines so far, and the teal quantity
 * dock under a chosen item. Saved the web's way — a draft the SERVER prices,
 * then issued: paid now in cash, or on the party's khata.
 */
export type DraftKind = Exclude<FlowKind, 'credit_note'>;

/**
 * The same screen writes an estimate, a sales order or a challan (`docKind`):
 * the web's editor uses the invoice's lines for all four. Those are saved as a
 * draft the server prices and open on their own screen; only a bill is issued
 * and paid here.
 */
export function NewBillScreen({ partyId, partyName, order, siteId, vehicle: vehicleIn, docKind, editId }: Readonly<{ partyId?: string; partyName?: string; order?: BillOrder; siteId?: string; vehicle?: BillVehicle; docKind?: DraftKind; /** A saved draft reopened (dev's /edit): its lines, then saved with its version. */ editId?: string }>): React.JSX.Element {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [party, setParty] = useState<Party>(partyId ? { id: partyId, name: partyName ?? '' } : null);
  const [paidNow, setPaidNow] = useState(!partyId);
  // A bill made from an order starts with the order's lines, at the order's rate.
  // Dev's auto-parts bill: Vehicle no., make and model, mechanic — only where vehicles are kept.
  const keepsVehicles = useAppSelector((s) => s.auth.session?.business?.features?.includes('part_numbers') ?? false);
  const [vehicle, setVehicle] = useState<BillVehicle>(vehicleIn ?? { number: '', model: '', mechanic: '' });
  const [lines, setLines] = useState<DraftLine[]>(() =>
    (order?.lines ?? []).map((l) => ({ item: { id: l.item_id, name: l.name, unitCode: '', allowDecimal: true, sellingPrice: l.rate, taxCode: '', onHand: null }, qty: Number(l.qty) }))
  );
  const [q, setQ] = useState('');
  const scan = useScanButton(setQ, 'new-bill-scan');
  const [found, setFound] = useState<SellItem[] | null>(null);
  const [picked, setPicked] = useState<{ item: SellItem; qty: number } | null>(null);
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Dev's G9: the company schemes running today, previewed on the bill; the server applies them again on save.
  const keepsSchemes = useAppSelector((s) => s.auth.session?.business?.features?.includes('schemes') ?? false);
  const [running, setRunning] = useState<readonly SchemeRow[]>([]);
  useEffect(() => {
    if (!keepsSchemes) return;
    const controller = new AbortController();
    runningSchemes(todayIst(), controller.signal).then(setRunning).catch(() => setRunning([]));
    return () => controller.abort();
  }, [keepsSchemes]);
  // One pair of keys per bill: a retry after a lost answer finds the same bill, never a second.
  const keys = useRef({ draft: newKey(), issue: newKey() });
  // An edited draft: read once, its version kept for the save. Until it is read nothing can be saved.
  const [editing, setEditing] = useState<{ version: number | null; number: string; failed?: boolean } | null>(null);
  // 409 `stale_version`: the draft was saved on another device since it was read here (the website's conflict dialog).
  const [conflict, setConflict] = useState<{ current: number | null } | null>(null);
  const [reread, setReread] = useState(0);
  const draftPath = editId ? (docKind ? `${FLOW_PATH[docKind]}/${encodeURIComponent(editId)}` : SALES_PATHS.ONE(editId)) : '';
  useEffect(() => {
    if (!editId) return;
    const controller = new AbortController();
    (docKind ? getFlow(docKind, editId, controller.signal) : getBill(editId, controller.signal))
      .then((doc) => {
        setParty(doc.partyId ? { id: doc.partyId, name: doc.partyName } : null);
        setPaidNow(!doc.partyId);
        setLines(
          doc.lines
            .filter((l) => l.itemId)
            .map((l) => ({ item: { id: l.itemId, name: l.description, unitCode: l.unitCode, allowDecimal: true, sellingPrice: l.unitPrice, taxCode: '', onHand: null }, qty: Number(l.qty) }))
        );
        setEditing({ version: doc.version, number: doc.number });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setEditing({ version: null, number: '', failed: true });
        setError(t('app.common.errorBody'));
      });
    return () => controller.abort();
  }, [editId, docKind, t, reread]);

  // The shop's items, narrowed as the merchant types (300 ms settle).
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchItems(q.trim(), controller.signal)
        .then(setFound)
        .catch(() => setFound((f) => f ?? []));
    }, q ? 300 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const pick = (item: SellItem) => {
    const existing = lines.find((l) => l.item.id === item.id);
    setPicked({ item, qty: existing?.qty ?? 1 });
    setError(null);
  };
  const commit = () => {
    if (!picked) return;
    setLines((ls) => {
      const rest = ls.filter((l) => l.item.id !== picked.item.id);
      if (picked.qty <= 0) return rest;
      const at = ls.findIndex((l) => l.item.id === picked.item.id);
      const next = [...rest];
      next.splice(at < 0 ? next.length : at, 0, { item: picked.item, qty: picked.qty });
      return next;
    });
    setPicked(null);
    setQ('');
  };
  const inBill = picked ? lines.some((l) => l.item.id === picked.item.id) : false;
  const schemeLines: SchemeLineInput[] = lines.map((l) => ({ item_id: l.item.id, qty: String(l.qty), unit_price: l.item.sellingPrice, unit_code: l.item.unitCode }));
  const preview = useMemo(() => (running.length ? { ...applySchemes(schemeLines, running), offer: nearestOffer(schemeLines, running) } : null), [running, lines]); // eslint-disable-line react-hooks/exhaustive-deps
  const lineOff = (i: number) => (preview ? discountPaise(schemeLines[i] as SchemeLineInput, preview.discounts[i] ?? null) : 0);
  const offPaise = lines.reduce((sum, _l, i) => sum + lineOff(i), 0);
  const total = String((Math.round(Number(itemsTotal(lines)) * 100) - offPaise) / 100);
  const ruleText = (r: SchemeRule) =>
    r.rule === 'free'
      ? t('sales.scheme.ruleFree', { buy: qtyText(r.buy_qty ?? '0'), free: qtyText(r.free_qty ?? '0') })
      : r.rule === 'per_unit'
        ? t('sales.scheme.rulePerUnit', { amount: formatInr(r.amount ?? '0') })
        : t('sales.scheme.rulePercent', { pct: qtyText(r.amount ?? '0'), amount: formatInr(r.min_bill ?? '0') });
  /** "Scheme PARLE-OCT · Buy 10, get 1 free" under the line a scheme counts or discounts. */
  const schemeNote = (i: number, itemId: string): string => {
    if (!preview) return '';
    const applied = preview.discounts[i];
    const scheme = (applied && running.find((r) => r.code === applied.scheme)) || running.find((r) => r.rule === 'free' && r.item_id === itemId);
    return scheme ? t('sales.scheme.onLine', { code: scheme.code, rule: ruleText(scheme) }) : '';
  };
  const offerScheme = preview?.offer ? running.find((r) => r.code === preview.offer?.scheme.code) : undefined;

  const save = async (version?: number | null) => {
    if (!lines.length) return;
    // An estimate, order or challan is sent to someone: the server will not send one without a customer.
    if (docKind && !party) return setError(t('app.sales.customerRequired'));
    setSaving(true);
    setError(null);
    if (editId) {
      try {
        if (!editing || editing.failed) return;
        const saved = await updateDraft(draftPath, { version: version !== undefined ? version : editing.version, partyId: party?.id ?? null, lines });
        setEditing({ ...editing, version: saved.version });
        if (docKind) {
          dispatch(snackbarShown({ message: t('app.sales.draftSaved', { amount: rupees(saved.total) }) }));
          nav.replace({ name: 'flow', kind: docKind, id: editId });
          return;
        }
        const issued = await issueDraftBill(editId, { version: saved.version, total: saved.total, paidNow: !party || paidNow, date: todayIst(), key: keys.current.issue });
        dispatch(snackbarShown({ message: t('app.sales.saved', { number: issued.number, amount: rupees(issued.grandTotal) }) }));
        nav.replace({ name: 'bill', id: editId });
      } catch (thrown) {
        const p = toApiError(thrown);
        if (p.code === 'stale_version') {
          const current = Number(p.details?.current_version);
          setConflict({ current: Number.isFinite(current) ? current : null });
        } else setError(p.status === 0 ? t('app.sales.offlineSave') : (p.message ?? t('app.common.errorBody')));
      } finally {
        setSaving(false);
      }
      return;
    }
    if (docKind) {
      try {
        const doc = await createFlowDraft(docKind, { partyId: party?.id ?? null, lines: lines.map((l) => ({ itemId: l.item.id, qty: String(l.qty) })), date: todayIst(), draftKey: keys.current.draft });
        dispatch(snackbarShown({ message: t('app.sales.draftSaved', { amount: rupees(doc.total) }) }));
        nav.replace({ name: 'flow', kind: docKind, id: doc.id });
      } catch (thrown) {
        const p = toApiError(thrown);
        setError(p.status === 0 ? t('app.sales.offlineSave') : (p.message ?? t('app.common.errorBody')));
      } finally {
        setSaving(false);
      }
      return;
    }
    const result = await dispatch(
      createBill({ partyId: party?.id ?? null, lines, date: todayIst(), paidNow: !party || paidNow, draftKey: keys.current.draft, issueKey: keys.current.issue, order: order ?? null, siteId, vehicle: keepsVehicles ? vehicle : null })
    );
    setSaving(false);
    if (createBill.fulfilled.match(result)) {
      dispatch(snackbarShown({ message: t('app.sales.saved', { number: result.payload.number, amount: rupees(result.payload.grandTotal) }) }));
      nav.replace({ name: 'bill', id: result.payload.id });
      return;
    }
    const p = result.payload;
    setError(p?.status === 0 ? t('app.sales.offlineSave') : (p?.message ?? t('app.common.errorBody')));
  };

  const shownItems = (found ?? []).filter((i) => !lines.some((l) => l.item.id === i.id) || q);

  const footer = picked ? (
    <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
      <UbQtyDock
        testID="bill-dock"
        qty={qtyText(picked.qty)}
        lessLabel={t('app.sales.less')}
        moreLabel={t('app.sales.more')}
        onLess={() => setPicked((p) => (p ? { ...p, qty: Math.max(inBill ? 0 : 1, p.qty - 1) } : p))}
        onMore={() => setPicked((p) => (p ? { ...p, qty: p.qty + 1 } : p))}
        action={{
          label: t(inBill ? (picked.qty === 0 ? 'app.sales.remove' : 'app.sales.update') : 'app.sales.addToBill'),
          onPress: commit,
          testID: 'bill-dock-add',
        }}
      />
    </View>
  ) : (
    <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
      {error ? (
        <UbText testID="new-bill-error" variant="caption" tone="give" accessibilityLiveRegion="polite">
          {error}
        </UbText>
      ) : null}
      <UbButton testID="new-bill-save" fullWidth busy={saving} disabled={!lines.length || (!!editId && (!editing || !!editing.failed))} onPress={() => void save()}>
        {lines.length ? t(docKind ? 'app.sales.saveDraftAmount' : 'app.sales.saveBill', { amount: rupees(total) }) : t('app.sales.addFirst')}
      </UbButton>
    </View>
  );

  return (
    <UbScreen
      testID="screen-new-bill"
      kind="pushed"
      title={editId ? t('sales.editor.editTitle', { title: editing?.number || t(docKind ? `${FLOW_NS[docKind]}.title` : 'app.sales.bill') }) : t(docKind ? `${FLOW_NS[docKind]}.new` : 'app.sales.newBill')}
      back={{ label: t('app.entry.close'), onPress: nav.pop, close: true, testID: 'new-bill-close' }}
      footer={footer}
    >
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {keepsVehicles ? (
          <View style={styles.vehicle}>
            <UbField testID="new-bill-vehicle" label={t('sales.editor.vehicleNo')} hint={t('sales.editor.vehicleHint')} value={vehicle.number} maxLength={20} autoCapitalize="characters"
              onChangeText={(x) => setVehicle((v) => ({ ...v, number: x.toUpperCase() }))} />
            <UbField testID="new-bill-vehicle-model" label={t('sales.editor.vehicleModel')} value={vehicle.model} maxLength={60} onChangeText={(x) => setVehicle((v) => ({ ...v, model: x }))} />
            <UbField testID="new-bill-mechanic" label={t('sales.editor.mechanic')} value={vehicle.mechanic} maxLength={60} onChangeText={(x) => setVehicle((v) => ({ ...v, mechanic: x }))} />
          </View>
        ) : null}
        {order ? (
          <UbText testID="new-bill-order" variant="caption" tone="muted">
            {t({ phone: 'sales.phone.billNote', custom: 'sales.customOrder.billNote', repair: 'sales.repair.billNote', cafe: 'sales.cafe.billNote' }[order.kind], { number: order.number, name: order.number, advance: rupees(order.advance ?? '0') })}
          </UbText>
        ) : null}
        <Pressable
          testID="new-bill-party"
          accessibilityRole="button"
          accessibilityLabel={`${t('app.sales.billFor')}: ${party?.name ?? t('app.sales.walkIn')}`}
          onPress={() => setSheet(true)}
          style={({ pressed }) => [styles.party, fieldEdge(colours, { focused: pressed })]}
        >
          {party ? <UbAvatar name={party.name} size={36} /> : <UbIcon name="users" size={22} color={colours.muted} />}
          <UbText variant="inputValue" numberOfLines={1} style={styles.flex}>
            {party?.name ?? t('app.sales.walkIn')}
          </UbText>
          <View style={[styles.chev, { backgroundColor: colours.surface }]}>
            <UbIcon name="chevron" size={18} color={colours.ink2} />
          </View>
        </Pressable>
        {party && !docKind ? (
          <UbPillTabs<'now' | 'khata'>
            testID="new-bill-pay"
            tabs={[
              { value: 'khata', label: t('app.sales.onKhata') },
              { value: 'now', label: t('app.sales.paidNow') },
            ]}
            value={paidNow ? 'now' : 'khata'}
            onChange={(v) => setPaidNow(v === 'now')}
          />
        ) : null}
        <UbSearchInput testID="new-bill-search" value={q} onChange={setQ} scan={scan} placeholder={t('app.sales.searchItem')} clearLabel={t('moneybook.common.close')} />
        {lines.length ? (
          <View>
            {lines.map((l, i) => (
              <UbListRow
                key={l.item.id}
                testID="new-bill-line"
                title={l.item.name}
                sub={`${qtyText(l.qty)} × ${formatInr(l.item.sellingPrice)}`}
                note={schemeNote(i, l.item.id)}
                amount={rupees(String((Math.round(Number(itemsTotal([l])) * 100) - lineOff(i)) / 100))}
                first={i === 0}
                last={i === lines.length - 1}
                onPress={() => pick(l.item)}
                accessibilityLabel={`${l.item.name}, ${qtyText(l.qty)} × ${formatInr(l.item.sellingPrice)}, ${t('app.sales.tapToChange')}`}
              />
            ))}
          </View>
        ) : null}
        {preview?.free.map((f) => (
          <UbListRow
            key={`${f.scheme}-${f.item_id}`}
            testID="new-bill-free"
            icon="star"
            title={t('sales.scheme.freeName', { name: lines.find((l) => l.item.id === f.item_id)?.item.name ?? '' })}
            sub={t('sales.scheme.freeFrom', { qty: qtyText(f.qty), unit: f.unit_code, code: f.scheme })}
            amount={rupees('0')}
            first
            last
          />
        ))}
        {preview?.offer && lines.length ? (
          <UbText testID="new-bill-offer" variant="caption" tone="muted">
            {t('sales.scheme.offer', {
              amount: formatInr(preview.offer.short),
              name: offerScheme?.item?.name ?? t('sales.scheme.thisBill'),
              pct: qtyText(preview.offer.scheme.amount ?? '0'),
              date: offerScheme ? longDay(offerScheme.valid_till, locale.startsWith('hi') ? 'hi' : 'en').split(', ')[1] ?? '' : '',
            })}
          </UbText>
        ) : null}
        {lines.length ? (
          <UbText variant="caption" tone="muted" testID="new-bill-note">
            {t('app.sales.itemsNote')}
          </UbText>
        ) : null}
        {picked ? (
          <View testID="new-bill-picked" style={[styles.picked, { backgroundColor: colours.surface, borderColor: colours.tealInk }]}>
            <UbText variant="rowTitle" numberOfLines={2}>
              {picked.item.name}
            </UbText>
            <UbText variant="caption" tone="muted">
              {[formatInr(picked.item.sellingPrice), picked.item.onHand !== null ? t('app.sales.inStock', { qty: qtyText(picked.item.onHand) }) : ''].filter(Boolean).join(' · ')}
            </UbText>
          </View>
        ) : null}
        {!picked && found !== null ? (
          shownItems.length ? (
            <View>
              {shownItems.map((item, i) => (
                <UbListRow
                  key={item.id}
                  testID="new-bill-item"
                  icon="box"
                  title={item.name}
                  sub={[formatInr(item.sellingPrice), item.onHand !== null ? t('app.sales.inStock', { qty: qtyText(item.onHand) }) : ''].filter(Boolean).join(' · ')}
                  first={i === 0}
                  last={i === shownItems.length - 1}
                  onPress={() => pick(item)}
                />
              ))}
            </View>
          ) : !q && found.length ? null : (
            <View style={styles.none}>
              <UbText variant="body" tone="muted" align="center" testID="new-bill-noitems">
                {q ? t('app.sales.noItemMatch') : t('app.sales.noItems')}
              </UbText>
              {q ? null : (
                <UbButton testID="new-bill-add-item" variant="outline" fullWidth onPress={() => nav.push({ name: 'itemForm' })}>
                  {t('app.home.addItem')}
                </UbButton>
              )}
            </View>
          )
        ) : null}
      </ScrollView>
      <PartySheet
        open={sheet}
        current={party}
        onClose={() => setSheet(false)}
        onPick={(p) => {
          setParty(p);
          setPaidNow(!p);
          setSheet(false);
        }}
      />
      <UbActionSheet open={!!conflict} onClose={() => setConflict(null)} title={t('sales.draft.conflictTitle')} closeLabel={t('moneybook.common.close')}>
        <UbText variant="body" tone="ink2">{t('sales.draft.conflictBody')}</UbText>
        <UbButton testID="bill-conflict-keep" fullWidth onPress={() => {
          // Keep mine: save again over the version now on the server, as the website's conflictResolved does.
          const current = conflict?.current ?? null;
          setConflict(null);
          if (editing) setEditing({ ...editing, version: current });
          void save(current);
        }}>{t('sales.draft.keepMine')}</UbButton>
        <UbButton testID="bill-conflict-server" variant="outline" fullWidth onPress={() => {
          // Use the saved one: drop this phone's changes and read the draft again.
          setConflict(null);
          setEditing(null);
          setReread((n) => n + 1);
        }}>{t('sales.draft.useServer')}</UbButton>
      </UbActionSheet>
    </UbScreen>
  );
}

/** Who the bill is for: Walk-in, or one of the shop's customers, searched on the server. */
function PartySheet({ open, current, onClose, onPick }: Readonly<{ open: boolean; current: Party; onClose: () => void; onPick: (p: Party) => void }>) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<PartyRow[]>([]);
  const maxHeight = useMemo(() => Dimensions.get('window').height * 0.45, []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchParties('customer', q, controller.signal)
        .then((page) => setRows(page.rows))
        .catch((thrown) => {
          if (!controller.signal.aborted) dispatch(snackbarShown({ message: t(toApiError(thrown).status === 0 ? 'common.network.offline' : 'app.common.errorBody') }));
        });
    }, q ? 300 : 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, q, dispatch, t]);

  return (
    <UbActionSheet open={open} onClose={onClose} title={t('app.sales.billFor')} closeLabel={t('moneybook.common.close')}>
      <View style={styles.sheetSearch}>
        <UbSearchInput testID="bill-party-search" value={q} onChange={setQ} placeholder={t('app.party.search')} clearLabel={t('moneybook.common.close')} />
      </View>
      <ScrollView style={{ maxHeight }} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetList}>
        <UbSheetOption testID="bill-party-walkin" label={t('app.sales.walkIn')} selected={!current} onPress={() => onPick(null)} />
        {rows.map((p) => (
          <UbSheetOption key={p.id} testID="bill-party-option" label={p.name} selected={current?.id === p.id} onPress={() => onPick({ id: p.id, name: p.name })} />
        ))}
      </ScrollView>
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  vehicle: { gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  party: { height: 56, borderRadius: 28, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 8 },
  chev: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  picked: { borderRadius: 24, borderWidth: 2, padding: 16, gap: 4 },
  none: { paddingVertical: 24, gap: 16 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, gap: 8 },
  sheetSearch: { marginBottom: 8 },
  sheetList: { gap: 8 },
});
