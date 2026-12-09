import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import {
  UbActionSheet,
  UbBadge,
  UbButton,
  UbChips,
  UbEmptyState,
  UbField,
  UbPillTabs,
  UbScreen,
  UbSearchInput,
  UbSelectField,
  UbSheetOption,
  UbSkeleton,
  UbText,
} from '../../../design-system';
import { usePermissions } from '../../../hooks/usePermissions';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { BRAND, useColours, type Tone } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { shortDate } from '../../moneybook/view-model/moneybookDisplay';
import { searchParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import {
  CAFE_MODES,
  createCafeOrder,
  linesSummary,
  listCafeOrders,
  updateCafeOrder,
  type CafeOrder,
  type CafeOrderKind,
  type CafeOrderList,
  type CafeOrderScope,
  type CafeOrderStatus,
} from '../api/cafeOrderService';
import { HOURS, hourLabel } from '../api/phoneOrderService';
import { newKey, searchItems } from '../api/salesService';
import type { SellItem } from '../types';

const TONE: Record<CafeOrderStatus, Tone> = {
  preparing: 'warn',
  ready: 'get',
  served: 'info',
  billed: 'muted',
  cancelled: 'muted',
};
const QTY = /^\d{0,4}(\.\d{0,3})?$/;
const MONEY = /^\d{0,9}(\.\d{0,2})?$/;
type Line = {
  item_id: string;
  name: string;
  qty: string;
  rate: string;
  note: string;
};
type Sheet =
  | { kind: 'order'; order: CafeOrder }
  | { kind: 'form'; order: CafeOrder | null }
  | { kind: 'party' }
  | { kind: 'item' }
  | null;
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);

/**
 * Open orders, dev's `/sales/cafe-orders` for a business with `cafe_orders`:
 * tokens and tables still being served, and advance orders (festival boxes,
 * cakes) with a ready time and an advance. A card shows what was ordered,
 * the total and how long ago; tapping it adds items, marks it ready or
 * served, takes payment (its bill settles it and takes the advance off) or
 * cancels it, keeping any advance for the customer.
 */
export function CafeOrdersScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const canBill = usePermissions().can('sales.invoice.write');
  const today = todayIst();
  const canWrite =
    useAppSelector(
      s =>
        s.auth.session?.tenants.find(
          x => x.id === s.auth.session?.activeTenantId,
        )?.role,
    ) !== 'accountant';
  const [scope, setScope] = useState<CafeOrderScope>('open');
  const [list, setList] = useState<CafeOrderList | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [sheet, setSheet] = useState<Sheet>(null);
  const [kind, setKind] = useState<CafeOrderKind>('token');
  const [table, setTable] = useState('');
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [readyOn, setReadyOn] = useState(addDays(today, 1));
  const [readyHour, setReadyHour] = useState('11');
  const [fulfil, setFulfil] = useState<'pickup' | 'deliver'>('pickup');
  const [advance, setAdvance] = useState('');
  const [mode, setMode] = useState('cash');
  const [error, setError] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [items, setItems] = useState<SellItem[]>([]);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const reload = useCallback(() => setNonce(n => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    listCafeOrders(scope, c.signal).then(
      d => {
        setList(d);
        setFailed(false);
        setNow(Date.now());
      },
      () => !c.signal.aborted && setFailed(true),
    );
    return () => c.abort();
  }, [scope, nonce]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (list) markReady('cafe-orders');
  }, [list]);
  useEffect(() => {
    if (sheet?.kind !== 'party' && sheet?.kind !== 'item') return;
    const c = new AbortController();
    const timer = setTimeout(() => {
      if (sheet.kind === 'party')
        searchParties('customer', find, c.signal).then(
          p => setParties([...p.rows]),
          () => undefined,
        );
      else searchItems(find.trim(), c.signal).then(setItems, () => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [find, sheet]);

  const name = (o: Pick<CafeOrder, 'kind' | 'number'>) =>
    t(`sales.cafe.name.${o.kind}`, { number: o.number });
  const title = (o: CafeOrder) =>
    o.kind === 'advance' && o.party ? `${o.number} · ${o.party.name}` : name(o);
  const when = (o: CafeOrder) =>
    o.kind === 'advance' && o.readyAt
      ? t('sales.cafe.readyWhen', {
          date: shortDate(o.readyAt.slice(0, 10), today),
          time: hourLabel(o.readyAt.slice(11, 13)),
        })
      : t('sales.cafe.minutes', {
          count: Math.max(
            0,
            Math.round((now - Date.parse(o.createdAt)) / 60000),
          ),
        });
  const say = (message: string) => dispatch(snackbarShown({ message }));
  const fail = (thrown: unknown) => {
    const e = toApiError(thrown);
    say(
      e.status === 0
        ? t('common.network.offline')
        : e.message || t('app.common.errorBody'),
    );
  };
  const move = async (o: CafeOrder, status: CafeOrderStatus) => {
    setSheet(null);
    try {
      await updateCafeOrder(o.id, { status });
      say(t(`sales.cafe.moved.${status}`, { name: name(o) }));
    } catch (thrown) {
      fail(thrown);
    } finally {
      reload();
    }
  };
  const openForm = (order: CafeOrder | null) => {
    setKind(order?.kind ?? (scope === 'advance' ? 'advance' : 'token'));
    setTable('');
    setParty(null);
    setLines([]);
    setReadyOn(addDays(today, 1));
    setReadyHour('11');
    setFulfil('pickup');
    setAdvance('');
    setMode('cash');
    setError(null);
    setSheet({ kind: 'form', order });
  };
  const save = async (order: CafeOrder | null) => {
    const real = lines.filter(l => Number(l.qty) > 0);
    if (!real.length) return setError(t('sales.cafe.needItem'));
    const wire = real.map(l => ({
      item_id: l.item_id,
      qty: l.qty,
      ...(l.note ? { note: l.note } : {}),
    }));
    setBusy(true);
    try {
      if (order) {
        // Adding to an order sends its lines with the new ones, as dev does.
        const merged = [
          ...order.lines.map(l => ({
            item_id: l.item_id,
            qty: l.qty,
            ...(l.note ? { note: l.note } : {}),
          })),
          ...wire,
        ];
        await updateCafeOrder(order.id, { lines: merged });
        say(t('sales.cafe.itemsSaved', { name: name(order) }));
      } else {
        const made = await createCafeOrder(
          {
            kind,
            table,
            partyId: party?.id ?? '',
            lines: wire,
            readyAt: `${readyOn}T${readyHour}:00`,
            fulfil,
            advance,
            advanceMode: mode,
          },
          key.current,
        );
        key.current = newKey();
        say(t('sales.cafe.saved', { name: name(made) }));
      }
      setSheet(null);
      reload();
    } catch (thrown) {
      const e = toApiError(thrown);
      if (e.status === 400 && /lines/.test(JSON.stringify(e.details ?? {})))
        setError(t('sales.cafe.linesWrong'));
      else fail(thrown);
    } finally {
      setBusy(false);
    }
  };
  const rows = list?.rows ?? [];

  const body = (() => {
    if (!list && failed)
      return (
        <UbEmptyState
          testID="cafe-error"
          icon="wifi"
          tone="give"
          alert
          title={t('sales.cafe.error')}
          description=""
          action={
            <UbButton testID="cafe-retry" fullWidth onPress={reload}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!list) return <UbSkeleton count={4} label={t('app.common.loading')} />;
    if (!rows.length)
      return (
        <UbEmptyState
          testID="cafe-empty"
          icon="bill"
          title={t(`sales.cafe.empty.${scope}.title`)}
          description={t(`sales.cafe.empty.${scope}.body`)}
        />
      );
    return (
      <>
        {rows.map(o => (
          <Pressable
            key={o.id}
            testID="cafe-card"
            accessibilityRole="button"
            onPress={() => setSheet({ kind: 'order', order: o })}
            style={[styles.card, { backgroundColor: colours.surface }]}
          >
            <View style={styles.head}>
              <UbText variant="rowTitle" style={styles.grow}>
                {title(o)}
              </UbText>
              <UbBadge
                tone={TONE[o.status]}
                label={t(`sales.cafe.status.${o.status}`)}
              />
            </View>
            <UbText variant="body" tone="ink2" numberOfLines={2}>
              {linesSummary(o.lines)}
            </UbText>
            <View style={styles.head}>
              <UbText variant="rowTitle" style={styles.grow}>
                {rupees(o.total)}
              </UbText>
              <UbText variant="caption" tone="muted">
                {when(o)}
              </UbText>
            </View>
          </Pressable>
        ))}
        {scope === 'open' ? (
          <View
            testID="cafe-swiggy"
            style={[
              styles.card,
              styles.dim,
              { backgroundColor: colours.surface },
            ]}
          >
            <View style={styles.head}>
              <UbText variant="rowTitle" style={styles.grow}>
                {t('sales.cafe.swiggy')}
              </UbText>
              <UbBadge label={t('sales.cafe.later')} />
            </View>
            <UbText variant="body" tone="ink2">
              {t('sales.cafe.notConnected')}
            </UbText>
          </View>
        ) : null}
      </>
    );
  })();

  const sheetBody = (() => {
    if (!sheet) return null;
    if (sheet.kind === 'order') {
      const o = sheet.order;
      return (
        <View style={styles.pad} testID="cafe-actions">
          {o.lines.map(l => (
            <View key={l.item_id} style={styles.head}>
              <UbText variant="body" style={styles.grow}>{`${l.name} × ${Number(
                l.qty,
              )}${l.note ? ` · ${l.note}` : ''}`}</UbText>
              <UbText variant="body">
                {rupees((Number(l.qty) * Number(l.rate)).toFixed(2))}
              </UbText>
            </View>
          ))}
          <UbText testID="cafe-actions-sum" variant="body" tone="ink2">
            {Number(o.advance) > 0
              ? t('sales.cafe.sumAdvance', {
                  total: rupees(o.total),
                  advance: rupees(o.advance),
                  balance: rupees(o.balance),
                })
              : t('sales.cafe.sum', { total: rupees(o.total) })}
          </UbText>
          {canWrite ? (
            <>
              <UbButton
                testID="cafe-bill"
                fullWidth
                onPress={() => {
                  setSheet(null);
                  nav.push({
                    name: 'newBill',
                    partyId: o.party?.id,
                    partyName: o.party?.name,
                    order: {
                      kind: 'cafe',
                      id: o.id,
                      number: name(o),
                      lines: o.lines,
                      advance: o.advance,
                    },
                  });
                }}
              >
                {t('sales.cafe.takePayment')}
              </UbButton>
              {canBill ? (
                <UbButton
                  testID="cafe-add-items"
                  variant="outline"
                  fullWidth
                  onPress={() => openForm(o)}
                >
                  {t('sales.cafe.addItems')}
                </UbButton>
              ) : null}
              {o.status !== 'ready' ? (
                <UbButton
                  testID="cafe-ready"
                  variant="outline"
                  fullWidth
                  onPress={() => void move(o, 'ready')}
                >
                  {t('sales.cafe.markReady')}
                </UbButton>
              ) : null}
              {o.kind !== 'advance' && o.status !== 'served' ? (
                <UbButton
                  testID="cafe-served"
                  variant="outline"
                  fullWidth
                  onPress={() => void move(o, 'served')}
                >
                  {t('sales.cafe.markServed')}
                </UbButton>
              ) : null}
              <UbButton
                testID="cafe-cancel"
                variant="text"
                fullWidth
                onPress={() => void move(o, 'cancelled')}
              >
                {Number(o.advance) > 0
                  ? t('sales.cafe.cancelAdvance')
                  : t('sales.cafe.cancel')}
              </UbButton>
            </>
          ) : null}
        </View>
      );
    }
    if (sheet.kind === 'party' || sheet.kind === 'item')
      return (
        <>
          <UbSearchInput
            testID="cafe-find"
            value={find}
            onChange={setFind}
            placeholder={
              sheet.kind === 'party'
                ? t('sales.cafe.customer')
                : t('sales.cafe.findItem')
            }
            clearLabel={t('moneybook.common.close')}
          />
          {sheet.kind === 'party'
            ? parties.map(p => (
                <UbSheetOption
                  key={p.id}
                  testID={`cafe-party-${p.id}`}
                  label={p.name}
                  selected={party?.id === p.id}
                  onPress={() => {
                    setParty({ id: p.id, name: p.name });
                    setSheet({ kind: 'form', order: null });
                  }}
                />
              ))
            : items.map(it => (
                <UbSheetOption
                  key={it.id}
                  testID={`cafe-item-${it.id}`}
                  label={`${it.name} · ${t('sales.cafe.rate', {
                    rate: rupees(it.sellingPrice),
                  })}`}
                  selected={lines.some(l => l.item_id === it.id)}
                  onPress={() => {
                    setLines(ls =>
                      ls.some(l => l.item_id === it.id)
                        ? ls
                        : [
                            ...ls,
                            {
                              item_id: it.id,
                              name: it.name,
                              qty: '1',
                              rate: it.sellingPrice,
                              note: '',
                            },
                          ],
                    );
                    setError(null);
                    setSheet(formBack);
                  }}
                />
              ))}
        </>
      );
    const adding = sheet.order;
    const total = lines.reduce(
      (sum, l) => sum + Number(l.qty || 0) * Number(l.rate),
      0,
    );
    return (
      <View style={styles.pad}>
        {!adding ? (
          <UbChips<CafeOrderKind>
            testID="cafe-kind"
            chips={(['token', 'table', 'advance'] as const).map(k => ({
              value: k,
              label: t(`sales.cafe.kind.${k}`),
            }))}
            selected={kind}
            onSelect={setKind}
          />
        ) : null}
        {!adding && kind === 'table' ? (
          <UbField
            testID="cafe-table"
            label={t('sales.cafe.table')}
            placeholder={t('sales.cafe.tablePlaceholder')}
            value={table}
            onChangeText={setTable}
            maxLength={20}
          />
        ) : null}
        {!adding ? (
          <UbSelectField
            testID="cafe-party"
            label={t('sales.cafe.customer')}
            value={party?.name}
            placeholder={t('sales.cafe.customer')}
            onPress={() => {
              setFind('');
              setSheet({ kind: 'party' });
            }}
          />
        ) : null}
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.cafe.items')}
        </UbText>
        {lines.map(l => (
          <View key={l.item_id} style={styles.line}>
            <View style={styles.head}>
              <View style={styles.grow}>
                <UbText variant="body">{l.name}</UbText>
                <UbText variant="caption" tone="muted">
                  {t('sales.cafe.rate', { rate: rupees(l.rate) })}
                </UbText>
              </View>
              <View style={styles.qty}>
                <UbField
                  testID={`cafe-qty-${l.item_id}`}
                  label={t('sales.cafe.qtyOf', { name: l.name })}
                  labelHidden
                  value={l.qty}
                  keyboardType="decimal-pad"
                  onChangeText={x =>
                    QTY.test(x) &&
                    setLines(ls =>
                      ls.map(y =>
                        y.item_id === l.item_id ? { ...y, qty: x } : y,
                      ),
                    )
                  }
                />
              </View>
              <UbButton
                testID={`cafe-remove-${l.item_id}`}
                variant="text"
                onPress={() =>
                  setLines(ls => ls.filter(y => y.item_id !== l.item_id))
                }
              >
                {t('sales.cafe.remove', { name: l.name })}
              </UbButton>
            </View>
            <UbField
              testID={`cafe-note-${l.item_id}`}
              label={t('sales.cafe.noteFor', { name: l.name })}
              labelHidden
              placeholder={t('sales.cafe.notePlaceholder')}
              value={l.note}
              maxLength={80}
              onChangeText={x =>
                setLines(ls =>
                  ls.map(y =>
                    y.item_id === l.item_id ? { ...y, note: x } : y,
                  ),
                )
              }
            />
          </View>
        ))}
        <UbButton
          testID="cafe-add-item"
          variant="outline"
          onPress={() => {
            setFind('');
            setFormBack({ kind: 'form', order: adding });
            setSheet({ kind: 'item' });
          }}
        >
          {t('sales.cafe.findItem')}
        </UbButton>
        {error ? (
          <UbText testID="cafe-error-line" variant="caption" tone="give">
            {error}
          </UbText>
        ) : null}
        <View style={styles.head}>
          <UbText variant="rowTitle" style={styles.grow}>
            {kind === 'advance' && !adding
              ? t('sales.cafe.balanceOnDelivery')
              : t('sales.cafe.total')}
          </UbText>
          <UbText testID="cafe-form-total" variant="rowTitle">
            {rupees(
              Math.max(
                0,
                total -
                  (kind === 'advance' && !adding ? Number(advance || 0) : 0),
              ).toFixed(2),
            )}
          </UbText>
        </View>
        {!adding && kind === 'advance' ? (
          <>
            <UbText variant="fieldLabel" tone="ink2">
              {t('sales.cafe.readyOn')}
            </UbText>
            <UbPillTabs<string>
              testID="cafe-ready-on"
              tabs={[1, 2, 3, 7].map(n => ({
                value: addDays(today, n),
                label: new Date(
                  `${addDays(today, n)}T00:00:00Z`,
                ).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  timeZone: 'UTC',
                }),
              }))}
              value={readyOn}
              onChange={setReadyOn}
            />
            <UbText variant="fieldLabel" tone="ink2">
              {t('sales.cafe.readyAt')}
            </UbText>
            <UbChips<string>
              testID="cafe-ready-hour"
              chips={HOURS.map(h => ({ value: h, label: hourLabel(h) }))}
              selected={readyHour}
              onSelect={setReadyHour}
            />
            <UbText variant="fieldLabel" tone="ink2">
              {t('sales.cafe.fulfil')}
            </UbText>
            <UbChips<'pickup' | 'deliver'>
              testID="cafe-fulfil"
              chips={[
                { value: 'pickup', label: t('sales.cafe.pickup') },
                { value: 'deliver', label: t('sales.cafe.deliver') },
              ]}
              selected={fulfil}
              onSelect={setFulfil}
            />
            <UbField
              testID="cafe-advance"
              label={t('sales.cafe.advance')}
              prefix="₹"
              value={advance}
              keyboardType="decimal-pad"
              onChangeText={x => MONEY.test(x) && setAdvance(x)}
            />
            {Number(advance) > 0 ? (
              <UbChips<string>
                testID="cafe-mode"
                chips={CAFE_MODES.map(m => ({
                  value: m,
                  label: t(`sales.repair.mode.${m}`),
                }))}
                selected={mode}
                onSelect={setMode}
              />
            ) : null}
            <UbText variant="caption" tone="muted">
              {t('sales.cafe.advanceNote')}
            </UbText>
          </>
        ) : null}
        <UbButton
          testID="cafe-save"
          fullWidth
          busy={busy}
          onPress={() => void save(adding)}
        >
          {adding
            ? t('sales.cafe.saveItems')
            : kind === 'advance'
            ? t('sales.cafe.saveAdvance')
            : t('sales.cafe.save')}
        </UbButton>
      </View>
    );
  })();
  const [formBack, setFormBack] = useState<Sheet>({
    kind: 'form',
    order: null,
  });
  const sheetTitle = !sheet
    ? ''
    : sheet.kind === 'order'
    ? title(sheet.order)
    : sheet.kind === 'party'
    ? t('sales.cafe.customer')
    : sheet.kind === 'item'
    ? t('sales.cafe.findItem')
    : sheet.order
    ? t('sales.cafe.addTo', { number: name(sheet.order) })
    : t(`sales.cafe.newKind.${kind}`);

  return (
    <UbScreen
      testID="screen-cafe-orders"
      kind="pushed"
      title={t('sales.cafe.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'cafe-back',
      }}
      footer={
        canWrite ? (
          <View
            style={[
              styles.foot,
              {
                backgroundColor: colours.surface,
                borderTopColor: colours.line,
              },
            ]}
          >
            {canBill ? (
              <UbButton
                testID="cafe-new"
                fullWidth
                onPress={() => openForm(null)}
              >
                {scope === 'advance'
                  ? t('sales.cafe.newAdvance')
                  : t('sales.cafe.new')}
              </UbButton>
            ) : null}
          </View>
        ) : undefined
      }
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={reload}
            tintColor={BRAND.teal}
            colors={[BRAND.teal]}
          />
        }
      >
        <UbText variant="body" tone="ink2">
          {t('sales.cafe.subtitle')}
        </UbText>
        <UbChips<CafeOrderScope>
          testID="cafe-scope"
          selected={scope}
          onSelect={setScope}
          chips={(['open', 'advance'] as const).map(s => ({
            value: s,
            label: list
              ? t('sales.repair.chip.withCount', {
                  label: t(`sales.cafe.chip.${s}`),
                  count: list.counts[s],
                })
              : t(`sales.cafe.chip.${s}`),
          }))}
        />
        {body}
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={sheetTitle}
        closeLabel={t('moneybook.common.close')}
      >
        {sheetBody}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 6 },
  dim: { opacity: 0.55 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  line: { gap: 6 },
  qty: { width: 88 },
  pad: { padding: 16, gap: 12 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
