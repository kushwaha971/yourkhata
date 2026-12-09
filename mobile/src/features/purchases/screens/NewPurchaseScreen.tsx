import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbAvatar,
  UbButton,
  UbField,
  UbIcon,
  UbListRow,
  UbPillTabs,
  UbScreen,
  UbSearchInput,
  UbSheetOption,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useScanButton } from '../../../hooks/useScanButton';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { fieldEdge } from '../../../design-system/fieldEdge';
import { todayIst } from '../../../utils/dates';
import { formatInr } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { searchParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import { newKey } from '../../sales/api/salesService';
import { qtyText } from '../../sales/view-model/billDisplay';
import {
  buyBody,
  createPurchaseDraft,
  createPurchaseOrder,
  recordPurchase,
  searchBuyItems,
  type BuyItem,
  type BuyLine,
} from '../api/purchaseService';

const QTY = /^\d{0,7}(\.\d{0,3})?$/;
const COST = /^\d{0,9}(\.\d{0,2})?$/;
const EXPIRY = /^(0[1-9]|1[0-2])\/(\d{4})$/;

/** "08/2027" → the month's last day, "2027-08-31": a strip's expiry is the end of the month printed on it. */
export const expiryDate = (text: string): string | null => {
  const m = EXPIRY.exec(text.trim());
  if (!m) return null;
  const last = new Date(Date.UTC(Number(m[2]), Number(m[1]), 0)).getUTCDate();
  return `${m[2]}-${m[1]}-${String(last).padStart(2, '0')}`;
};

type Supplier = { readonly id: string; readonly name: string } | null;
export type BuyKind = 'purchase_bill' | 'purchase_order';

/**
 * Dev's purchase editor (PUR-01) for the phone: who it is from (a saved
 * supplier, required), the supplier's own bill number, and each item at the
 * cost it came in at — with its batch and expiry, or its IMEI numbers, where
 * the item keeps them. A bill is recorded (Pay later, or Paid now for the
 * server's own total); an order is saved as a draft and sent from its page.
 */
export function NewPurchaseScreen({
  kind,
}: Readonly<{ kind: BuyKind }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const order = kind === 'purchase_order';
  const [supplier, setSupplier] = useState<Supplier>(null);
  const [invoice, setInvoice] = useState('');
  const [lines, setLines] = useState<BuyLine[]>([]);
  const [paidNow, setPaidNow] = useState(false);
  const [q, setQ] = useState('');
  const scan = useScanButton(setQ, 'new-purchase-scan');
  const [found, setFound] = useState<BuyItem[] | null>(null);
  const [editing, setEditing] = useState<BuyLine | null>(null);
  const [sheet, setSheet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A draft that was made survives a failed record, so a retry records it rather than writing another.
  const draft = useRef<{
    id: string;
    version: number | null;
    total: string;
  } | null>(null);
  const recordKey = useRef(newKey());

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        searchBuyItems(q.trim(), controller.signal)
          .then(setFound)
          .catch(() => setFound(f => f ?? []));
      },
      q ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const pick = (item: BuyItem) => {
    const existing = lines.find(l => l.item.id === item.id);
    setEditing(
      existing ?? {
        item,
        qty: '1',
        cost:
          item.cost && Number(item.cost) > 0 ? String(Number(item.cost)) : '',
        batchNo: '',
        expiry: '',
        serials: [],
      },
    );
    setQ('');
    setError(null);
  };
  const keep = (line: BuyLine | null, remove = false) => {
    if (!line) return;
    setLines(ls => {
      const at = ls.findIndex(l => l.item.id === line.item.id);
      if (remove) return ls.filter(l => l.item.id !== line.item.id);
      if (at < 0) return [...ls, line];
      const next = [...ls];
      next[at] = line;
      return next;
    });
    setEditing(null);
  };
  // A line is ready when it has a quantity, a cost, and — where the item keeps them — its IMEIs (one per piece) or batch and expiry.
  const lineProblem = (l: BuyLine): string | null => {
    if (!(Number(l.qty) > 0)) return t('purchases.line.qty');
    if (!(Number(l.cost) > 0)) return t('purchases.line.cost');
    if (l.item.tracking === 'serial' && l.serials.length !== Number(l.qty))
      return t('items.picker.serials.count', {
        entered: l.serials.length,
        total: qtyText(l.qty),
      });
    if (
      l.item.tracking === 'batch' &&
      (!l.batchNo.trim() || !expiryDate(l.expiry))
    )
      return `${t('purchases.batch.no')} · ${t('purchases.batch.expiry')}`;
    return null;
  };
  const estimate =
    lines.reduce(
      (sum, l) => sum + Math.round(Number(l.qty) * Number(l.cost) * 100),
      0,
    ) / 100;

  const save = async () => {
    if (saving) return;
    if (!supplier) return setError(t('purchases.editor.supplierRequired'));
    const bad = lines.findIndex(l => lineProblem(l));
    if (bad >= 0)
      return setError(t('purchases.line.incomplete', { n: bad + 1 }));
    if (!lines.length) return;
    setSaving(true);
    setError(null);
    const date = todayIst();
    const body = buyBody({
      partyId: supplier.id,
      supplierInvoice: invoice,
      date,
      lines: lines.map(l => ({
        ...l,
        expiry: l.item.tracking === 'batch' ? expiryDate(l.expiry) ?? '' : '',
      })),
    });
    try {
      if (order) {
        const made = await createPurchaseOrder(body);
        dispatch(
          snackbarShown({
            message: t('app.sales.draftSaved', {
              amount: formatInr(String(estimate)),
            }),
          }),
        );
        nav.replace({ name: 'purchase', kind, id: made.id });
        return;
      }
      draft.current = draft.current ?? (await createPurchaseDraft(body));
      const recorded = await recordPurchase(
        draft.current,
        { paidNow, date },
        recordKey.current,
      );
      dispatch(
        snackbarShown({
          message: t('purchases.editor.recorded', {
            number: recorded.number ?? '',
            amount: formatInr(recorded.total),
            name: supplier.name,
          }),
        }),
      );
      nav.replace({ name: 'purchase', kind, id: draft.current.id });
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(
        e.status === 0
          ? t('app.sales.offlineSave')
          : e.message ||
              t(
                order
                  ? 'purchases.editor.error.save'
                  : 'purchases.editor.error.record',
              ),
      );
    } finally {
      setSaving(false);
    }
  };

  const shown = (found ?? []).filter(
    i => q || !lines.some(l => l.item.id === i.id),
  );

  return (
    <UbScreen
      testID="screen-new-purchase"
      kind="pushed"
      title={t(order ? 'purchases.order.new' : 'purchases.editor.newTitle')}
      back={{
        label: t('app.entry.close'),
        onPress: nav.pop,
        close: true,
        testID: 'new-purchase-close',
      }}
      footer={
        <View
          style={[
            styles.foot,
            { backgroundColor: colours.surface, borderTopColor: colours.line },
          ]}
        >
          {error ? (
            <UbText
              testID="new-purchase-error"
              variant="caption"
              tone="give"
              accessibilityLiveRegion="polite"
            >
              {error}
            </UbText>
          ) : null}
          <UbButton
            testID="new-purchase-save"
            fullWidth
            busy={saving}
            disabled={!lines.length}
            onPress={() => void save()}
          >
            {order
              ? t('purchases.editor.saveDraft')
              : t('purchases.editor.record')}
          </UbButton>
        </View>
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          testID="new-purchase-supplier"
          accessibilityRole="button"
          accessibilityLabel={`${t('purchases.editor.supplier')}: ${
            supplier?.name ?? t('purchases.editor.supplierPlaceholder')
          }`}
          onPress={() => setSheet(true)}
          style={({ pressed }) => [
            styles.party,
            fieldEdge(colours, { focused: pressed }),
          ]}
        >
          {supplier ? (
            <UbAvatar name={supplier.name} size={36} />
          ) : (
            <UbIcon name="truck" size={22} color={colours.muted} />
          )}
          <UbText
            variant={supplier ? 'inputValue' : 'input'}
            tone={supplier ? 'ink' : 'muted'}
            numberOfLines={1}
            style={styles.flex}
          >
            {supplier?.name ?? t('purchases.editor.supplierPlaceholder')}
          </UbText>
          <View style={[styles.chev, { backgroundColor: colours.surface }]}>
            <UbIcon name="chevron" size={18} color={colours.ink2} />
          </View>
        </Pressable>
        {order ? null : (
          <>
            <UbField
              testID="new-purchase-invoice"
              label={t('purchases.editor.supplierInvoice')}
              placeholder={t('purchases.editor.supplierInvoicePlaceholder')}
              value={invoice}
              onChangeText={setInvoice}
              maxLength={48}
              autoCapitalize="characters"
            />
            <UbPillTabs<'later' | 'now'>
              testID="new-purchase-pay"
              tabs={[
                { value: 'later', label: t('purchases.payment.later') },
                { value: 'now', label: t('app.sales.paidNow') },
              ]}
              value={paidNow ? 'now' : 'later'}
              onChange={v => setPaidNow(v === 'now')}
            />
          </>
        )}
        {lines.length ? (
          <View>
            {lines.map((l, i) => {
              const problem = lineProblem(l);
              return (
                <UbListRow
                  key={l.item.id}
                  testID="new-purchase-line"
                  title={l.item.name}
                  sub={`${qtyText(l.qty)} ${l.item.unitCode} × ${
                    l.cost ? formatInr(l.cost) : '—'
                  }`}
                  note={
                    problem ??
                    (l.item.tracking === 'batch'
                      ? `${l.batchNo} · ${l.expiry}`
                      : l.item.tracking === 'serial'
                      ? l.serials.join(', ')
                      : undefined)
                  }
                  amount={formatInr(
                    String(
                      Math.round(Number(l.qty) * Number(l.cost) * 100) / 100,
                    ),
                  )}
                  first={i === 0}
                  last={i === lines.length - 1}
                  onPress={() => setEditing(l)}
                />
              );
            })}
          </View>
        ) : null}
        {lines.length ? (
          <UbText testID="new-purchase-note" variant="caption" tone="muted">
            {t(
              order
                ? 'purchases.line.orderCostNote'
                : 'purchases.line.costPlaceholder',
            )}
          </UbText>
        ) : null}
        <UbSearchInput
          testID="new-purchase-search"
          value={q}
          onChange={setQ}
          scan={scan}
          placeholder={t('purchases.line.quickAdd.placeholder')}
          clearLabel={t('moneybook.common.close')}
        />
        {found !== null ? (
          shown.length ? (
            <View>
              {shown.map((item, i) => (
                <UbListRow
                  key={item.id}
                  testID="new-purchase-item"
                  icon="box"
                  title={item.name}
                  sub={
                    item.cost && Number(item.cost) > 0
                      ? `${t('purchases.line.cost')} ${formatInr(item.cost)}`
                      : item.unitCode
                  }
                  first={i === 0}
                  last={i === shown.length - 1}
                  onPress={() => pick(item)}
                />
              ))}
            </View>
          ) : q ? (
            <UbText
              variant="body"
              tone="muted"
              align="center"
              testID="new-purchase-noitems"
              style={styles.none}
            >
              {t('purchases.line.itemEmpty')}
            </UbText>
          ) : null
        ) : null}
      </ScrollView>
      <SupplierSheet
        open={sheet}
        current={supplier}
        onClose={() => setSheet(false)}
        onPick={p => {
          setSupplier(p);
          setSheet(false);
          setError(null);
        }}
      />
      {editing ? (
        <LineSheet
          key={editing.item.id}
          line={editing}
          isNew={!lines.some(l => l.item.id === editing.item.id)}
          onClose={() => setEditing(null)}
          onKeep={keep}
        />
      ) : null}
    </UbScreen>
  );
}

/** One line's quantity and cost, and its batch and expiry or IMEI numbers where the item keeps them. */
function LineSheet({
  line,
  isNew,
  onClose,
  onKeep,
}: Readonly<{
  line: BuyLine;
  isNew: boolean;
  onClose: () => void;
  onKeep: (l: BuyLine, remove?: boolean) => void;
}>) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<BuyLine>(line);
  const [imei, setImei] = useState('');
  const serial = draft.item.tracking === 'serial';
  const addImei = () => {
    const v = imei.trim();
    if (!v || draft.serials.includes(v)) return setImei('');
    setDraft(d => ({
      ...d,
      serials: [...d.serials, v],
      qty: String(d.serials.length + 1),
    }));
    setImei('');
  };
  return (
    <UbActionSheet
      open
      onClose={onClose}
      title={draft.item.name}
      closeLabel={t('moneybook.common.close')}
      footer={
        <>
          <UbButton
            testID="line-keep"
            fullWidth
            disabled={!(Number(draft.qty) > 0)}
            onPress={() => onKeep(draft)}
          >
            {t(isNew ? 'app.sales.addToBill' : 'app.sales.update')}
          </UbButton>
          {isNew ? null : (
            <UbButton
              testID="line-remove"
              variant="text"
              fullWidth
              onPress={() => onKeep(draft, true)}
            >
              {t('app.sales.remove')}
            </UbButton>
          )}
        </>
      }
    >
      <View style={styles.sheetBody}>
        {serial ? (
          <>
            <UbField
              testID="line-imei"
              label={t('items.picker.serials.label')}
              hint={t('items.picker.serials.count', {
                entered: draft.serials.length,
                total: draft.serials.length,
              })}
              placeholder={t('items.picker.serials.placeholder')}
              value={imei}
              onChangeText={setImei}
              onSubmitEditing={addImei}
              returnKeyType="done"
              blurOnSubmit={false}
              maxLength={40}
            />
            {draft.serials.map(s => (
              <UbSheetOption
                key={s}
                testID="line-imei-row"
                label={s}
                selected
                onPress={() =>
                  setDraft(d => ({
                    ...d,
                    serials: d.serials.filter(x => x !== s),
                    qty: String(d.serials.length - 1),
                  }))
                }
              />
            ))}
          </>
        ) : (
          <UbField
            testID="line-qty"
            label={`${t('purchases.line.qty')} (${draft.item.unitCode})`}
            value={draft.qty}
            keyboardType="decimal-pad"
            onChangeText={x => QTY.test(x) && setDraft(d => ({ ...d, qty: x }))}
          />
        )}
        <UbField
          testID="line-cost"
          label={t('purchases.line.cost')}
          hint={t('purchases.line.costPlaceholder')}
          value={draft.cost}
          keyboardType="decimal-pad"
          onChangeText={x => COST.test(x) && setDraft(d => ({ ...d, cost: x }))}
        />
        {draft.item.tracking === 'batch' ? (
          <>
            <UbField
              testID="line-batch"
              label={t('purchases.batch.no')}
              value={draft.batchNo}
              maxLength={40}
              autoCapitalize="characters"
              onChangeText={x => setDraft(d => ({ ...d, batchNo: x }))}
            />
            <UbField
              testID="line-expiry"
              label={t('purchases.batch.expiry')}
              placeholder="MM/YYYY"
              value={draft.expiry}
              keyboardType="number-pad"
              maxLength={7}
              error={
                draft.expiry.length === 7 && !expiryDate(draft.expiry)
                  ? 'MM/YYYY'
                  : undefined
              }
              onChangeText={x => {
                const digits = x.replace(/\D/g, '').slice(0, 6);
                setDraft(d => ({
                  ...d,
                  expiry:
                    digits.length > 2
                      ? `${digits.slice(0, 2)}/${digits.slice(2)}`
                      : digits,
                }));
              }}
            />
          </>
        ) : null}
      </View>
    </UbActionSheet>
  );
}

/** Who it is from: one of the shop's suppliers, searched on the server. */
function SupplierSheet({
  open,
  current,
  onClose,
  onPick,
}: Readonly<{
  open: boolean;
  current: Supplier;
  onClose: () => void;
  onPick: (p: Supplier) => void;
}>) {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<PartyRow[]>([]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        searchParties('supplier', q, controller.signal)
          .then(page => setRows(page.rows))
          .catch(() => undefined);
      },
      q ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, q]);
  return (
    <UbActionSheet
      open={open}
      onClose={onClose}
      title={t('purchases.editor.supplier')}
      closeLabel={t('moneybook.common.close')}
    >
      <UbSearchInput
        testID="purchase-supplier-search"
        value={q}
        onChange={setQ}
        placeholder={t('purchases.editor.supplierPlaceholder')}
        clearLabel={t('moneybook.common.close')}
      />
      {rows.map(p => (
        <UbSheetOption
          key={p.id}
          testID="purchase-supplier-option"
          label={p.name}
          selected={current?.id === p.id}
          onPress={() => onPick({ id: p.id, name: p.name })}
        />
      ))}
    </UbActionSheet>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  flex: { flex: 1, minWidth: 0 },
  party: {
    height: 56,
    borderRadius: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 12,
    paddingRight: 8,
  },
  chev: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  none: { paddingVertical: 24 },
  foot: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 8,
  },
  sheetBody: { gap: 12 },
});
