import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Linking,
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
  UbListRow,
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
import { BRAND, useColours } from '../../../theme';
import { todayIst } from '../../../utils/dates';
import { rupees } from '../../../utils/money';
import { markReady } from '../../../utils/perf';
import { useBusinessNav } from '../../business/navigation';
import { searchParties } from '../../parties/api/partyService';
import type { PartyRow } from '../../parties/types';
import {
  createPhoneOrder,
  HOURS,
  hourLabel,
  itemsSummary,
  listPhoneOrders,
  movePhoneOrder,
  orderText,
  PAYS,
  readPhoneList,
  type PhoneOrder,
  type PhoneOrderFulfil,
  type PhoneOrderList,
  type PhoneOrderPay,
  type PhoneOrderStage,
  type PhoneOrderStatus,
} from '../api/phoneOrderService';
import { newKey, searchItems } from '../api/salesService';
import type { SellItem } from '../types';

const STAGES: readonly PhoneOrderStage[] = ['to_pack', 'out', 'delivered'];
const TONE = { udhaar: 'warn', upi: 'info', cash: 'get' } as const;
const QTY = /^\d{0,6}(\.\d{0,3})?$/;
type Line = { item_id: string; name: string; qty: string; rate: string };
type Sheet =
  | { kind: 'order'; order: PhoneOrder }
  | { kind: 'new' }
  | { kind: 'party' }
  | { kind: 'item' }
  | null;

/**
 * Phone orders, dev's `/sales/phone-orders`: lists a customer phoned in or
 * sent on WhatsApp. To pack → (Make bill) → Out for delivery → Delivered
 * today, with counts on each chip. A new order takes a pasted list the server
 * reads into items (asking about the pieces it cannot match), when to deliver,
 * home delivery or pick-up, and how they will pay. Only with `phone_orders`.
 */
export function PhoneOrdersScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const canBill = usePermissions().can('sales.invoice.write');
  const today = todayIst();
  const role = useAppSelector(
    s =>
      s.auth.session?.tenants.find(x => x.id === s.auth.session?.activeTenantId)
        ?.role,
  );
  const canWrite = role !== 'accountant';
  const [stage, setStage] = useState<PhoneOrderStage>('to_pack');
  const [q, setQ] = useState('');
  const [list, setList] = useState<PhoneOrderList | null>(null);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [party, setParty] = useState<{ id: string; name: string } | null>(null);
  const [listText, setListText] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [deliverOn, setDeliverOn] = useState(today);
  const [hour, setHour] = useState('18');
  const [fulfil, setFulfil] = useState<PhoneOrderFulfil>('home');
  const [pay, setPay] = useState<PhoneOrderPay>('udhaar');
  const [find, setFind] = useState('');
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [items, setItems] = useState<SellItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const reload = useCallback(() => setNonce(n => n + 1), []);

  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(
      () =>
        listPhoneOrders({ q: q.trim(), stage }, c.signal).then(
          next => {
            setList(next);
            setFailed(false);
          },
          () => !c.signal.aborted && setFailed(true),
        ),
      q ? 300 : 0,
    );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q, stage, nonce]);
  useEffect(() => {
    if (list) markReady('phone-orders');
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

  const say = (message: string) => dispatch(snackbarShown({ message }));
  const fail = (thrown: unknown) => {
    const e = toApiError(thrown);
    say(
      e.status === 0
        ? t('common.network.offline')
        : e.message || t('app.common.errorBody'),
    );
  };
  const move = async (o: PhoneOrder, status: PhoneOrderStatus) => {
    setSheet(null);
    try {
      await movePhoneOrder(o.id, status);
      say(t(`sales.phone.moved.${status}`, { number: o.number }));
    } catch (thrown) {
      fail(thrown);
    } finally {
      reload();
    }
  };
  const startNew = () => {
    setParty(null);
    setListText('');
    setLines([]);
    setUnmatched([]);
    setDeliverOn(today);
    setHour('18');
    setFulfil('home');
    setPay('udhaar');
    setError(null);
    setSheet({ kind: 'new' });
  };
  const read = async () => {
    if (!listText.trim()) return;
    setBusy(true);
    try {
      const r = await readPhoneList(listText);
      setLines(ls => {
        const next = [...ls];
        for (const m of r.matched)
          if (!next.some(l => l.item_id === m.item_id))
            next.push({
              item_id: m.item_id,
              name: m.name,
              qty: String(Number(m.qty)),
              rate: m.rate,
            });
        return next;
      });
      setUnmatched([...r.unmatched]);
      setError(null);
    } catch (thrown) {
      fail(thrown);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const real = lines.filter(l => Number(l.qty) > 0);
    if (!real.length) return setError(t('sales.phone.needItem'));
    setBusy(true);
    try {
      const o = await createPhoneOrder(
        {
          partyId: party?.id ?? '',
          lines: real.map(l => ({ item_id: l.item_id, qty: l.qty })),
          listText,
          deliverBy: deliverOn ? `${deliverOn}T${hour}:00` : '',
          fulfil,
          pay,
        },
        key.current,
      );
      key.current = newKey();
      setSheet(null);
      say(t('sales.phone.saved', { number: o.number }));
      setStage('to_pack');
      reload();
    } catch (thrown) {
      fail(thrown);
    } finally {
      setBusy(false);
    }
  };
  const deliverText = (o: PhoneOrder) =>
    o.fulfil === 'pickup'
      ? t('sales.phone.picksUp')
      : !o.deliverBy
      ? t('sales.phone.fulfil.home')
      : t('sales.phone.byWhen', { time: hourLabel(o.deliverBy.slice(11, 13)) });
  const share = (o: PhoneOrder) => {
    const mobile = o.party.mobile?.replace(/\D/g, '').slice(-10);
    if (mobile)
      void Linking.openURL(
        `https://wa.me/91${mobile}?text=${encodeURIComponent(
          orderText(o, t('sales.phone.shareTotal', { total: rupees(o.total) })),
        )}`,
      );
  };
  const rows = list?.rows ?? [];

  const body = (() => {
    if (!list && failed)
      return (
        <UbEmptyState
          testID="phone-error"
          icon="wifi"
          tone="give"
          alert
          title={t('sales.phone.error')}
          description={t('app.common.errorBody')}
          action={
            <UbButton testID="phone-retry" fullWidth onPress={reload}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      );
    if (!list) return <UbSkeleton count={4} label={t('sales.phone.loading')} />;
    if (!rows.length)
      return q.trim() ? (
        <UbEmptyState
          testID="phone-no-match"
          icon="search"
          title={t('sales.phone.noMatch')}
          description=""
        />
      ) : (
        <UbEmptyState
          testID="phone-empty"
          icon="phone"
          title={t(`sales.phone.empty.${stage}.title`)}
          description={t(`sales.phone.empty.${stage}.body`)}
        />
      );
    return (
      <View>
        {rows.map((o, i) => (
          <UbListRow
            key={o.id}
            testID="phone-order-row"
            title={`${o.number} · ${o.party.name}`}
            sub={`${itemsSummary(o.lines, count =>
              t('sales.phone.itemsCount', { count }),
            )} · ${deliverText(o)} · ${rupees(o.total)}`}
            trailing={
              <UbBadge
                tone={TONE[o.pay]}
                label={t(`sales.phone.payShown.${o.pay}`)}
              />
            }
            first={i === 0}
            last={i === rows.length - 1}
            chevron
            onPress={() => setSheet({ kind: 'order', order: o })}
          />
        ))}
      </View>
    );
  })();

  const sheetBody = (() => {
    if (!sheet) return null;
    if (sheet.kind === 'order') {
      const o = sheet.order;
      return (
        <View style={styles.pad} testID="phone-actions">
          {o.lines.map(l => (
            <View key={l.item_id} style={styles.pair}>
              <UbText variant="body" style={styles.grow}>{`${l.name} × ${Number(
                l.qty,
              )}`}</UbText>
              <UbText variant="body">
                {rupees((Number(l.qty) * Number(l.rate)).toFixed(2))}
              </UbText>
            </View>
          ))}
          <UbText variant="body" tone="ink2">
            {t('sales.phone.summary', {
              total: rupees(o.total),
              deliver: deliverText(o),
              pay: t(`sales.phone.payShown.${o.pay}`),
            })}
          </UbText>
          {canWrite && o.status === 'to_pack' ? (
            <UbButton
              testID="phone-bill"
              fullWidth
              onPress={() => {
                setSheet(null);
                nav.push({
                  name: 'newBill',
                  partyId: o.party.id,
                  partyName: o.party.name,
                  order: {
                    kind: 'phone',
                    id: o.id,
                    number: o.number,
                    lines: o.lines,
                  },
                });
              }}
            >
              {t('sales.phone.makeBill')}
            </UbButton>
          ) : null}
          {canWrite && o.status === 'out' ? (
            <UbButton
              testID="phone-delivered"
              fullWidth
              onPress={() => void move(o, 'delivered')}
            >
              {t('sales.phone.markDelivered')}
            </UbButton>
          ) : null}
          {o.invoiceId ? (
            <UbButton
              testID="phone-open-bill"
              variant="outline"
              fullWidth
              onPress={() => {
                setSheet(null);
                nav.push({ name: 'bill', id: o.invoiceId ?? '' });
              }}
            >
              {t('sales.phone.openBill')}
            </UbButton>
          ) : null}
          {o.party.mobile ? (
            <UbButton
              testID="phone-share"
              variant="outline"
              fullWidth
              onPress={() => share(o)}
            >
              {t('sales.phone.share')}
            </UbButton>
          ) : null}
          {canWrite && o.status === 'to_pack' ? (
            <UbButton
              testID="phone-cancel"
              variant="text"
              fullWidth
              onPress={() => void move(o, 'cancelled')}
            >
              {t('sales.phone.cancel')}
            </UbButton>
          ) : null}
        </View>
      );
    }
    if (sheet.kind === 'party' || sheet.kind === 'item')
      return (
        <>
          <UbSearchInput
            testID="phone-find"
            value={find}
            onChange={setFind}
            placeholder={
              sheet.kind === 'party'
                ? t('sales.phone.customer')
                : t('sales.cafe.findItem')
            }
            clearLabel={t('moneybook.common.close')}
          />
          {sheet.kind === 'party'
            ? parties.map(p => (
                <UbSheetOption
                  key={p.id}
                  testID={`phone-party-${p.id}`}
                  label={p.name}
                  selected={party?.id === p.id}
                  onPress={() => {
                    setParty({ id: p.id, name: p.name });
                    setSheet({ kind: 'new' });
                  }}
                />
              ))
            : items.map(it => (
                <UbSheetOption
                  key={it.id}
                  testID={`phone-item-${it.id}`}
                  label={it.name}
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
                            },
                          ],
                    );
                    setError(null);
                    setSheet({ kind: 'new' });
                  }}
                />
              ))}
        </>
      );
    return (
      <View style={styles.pad}>
        <UbSelectField
          testID="phone-party"
          label={t('sales.phone.customer')}
          value={party?.name}
          placeholder={t('sales.phone.customer')}
          onPress={() => {
            setFind('');
            setSheet({ kind: 'party' });
          }}
        />
        <UbField
          testID="phone-list"
          label={t('sales.phone.list')}
          placeholder={t('sales.phone.listPlaceholder')}
          hint={t('sales.phone.listHint')}
          value={listText}
          onChangeText={setListText}
          multiline
        />
        <UbButton
          testID="phone-read"
          variant="outline"
          busy={busy}
          disabled={!listText.trim()}
          onPress={() => void read()}
        >
          {t('sales.phone.read')}
        </UbButton>
        {unmatched.length ? (
          <>
            <UbText variant="caption" tone="warn">
              {t('sales.phone.ask', { count: unmatched.length })}
            </UbText>
            {unmatched.map(piece => (
              <UbButton
                key={piece}
                testID="phone-find-piece"
                variant="text"
                onPress={() => {
                  setUnmatched(u => u.filter(x => x !== piece));
                  setFind(piece);
                  setSheet({ kind: 'item' });
                }}
              >
                {t('sales.phone.findThis', { piece })}
              </UbButton>
            ))}
          </>
        ) : null}
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.cafe.items')}
        </UbText>
        {lines.map(l => (
          <View key={l.item_id} style={styles.pair}>
            <UbText variant="body" style={styles.grow}>
              {l.name}
            </UbText>
            <View style={styles.qty}>
              <UbField
                testID={`phone-qty-${l.item_id}`}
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
              testID={`phone-remove-${l.item_id}`}
              variant="text"
              onPress={() =>
                setLines(ls => ls.filter(y => y.item_id !== l.item_id))
              }
            >
              {t('sales.cafe.remove', { name: l.name })}
            </UbButton>
          </View>
        ))}
        <UbButton
          testID="phone-add-item"
          variant="outline"
          onPress={() => {
            setFind('');
            setSheet({ kind: 'item' });
          }}
        >
          {t('sales.cafe.findItem')}
        </UbButton>
        {error ? (
          <UbText testID="phone-error-line" variant="caption" tone="give">
            {error}
          </UbText>
        ) : null}
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.phone.deliverOn')}
        </UbText>
        <UbPillTabs<string>
          testID="phone-day"
          tabs={[0, 1].map(n => ({
            value: new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000)
              .toISOString()
              .slice(0, 10),
            label: n
              ? new Date(
                  Date.parse(`${today}T00:00:00Z`) + 86_400_000,
                ).toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  timeZone: 'UTC',
                })
              : t('expenses.period.today'),
          }))}
          value={deliverOn}
          onChange={setDeliverOn}
        />
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.phone.by')}
        </UbText>
        <UbChips<string>
          testID="phone-hour"
          chips={HOURS.map(h => ({ value: h, label: hourLabel(h) }))}
          selected={hour}
          onSelect={setHour}
        />
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.phone.where')}
        </UbText>
        <UbChips<PhoneOrderFulfil>
          testID="phone-fulfil"
          chips={(['home', 'pickup'] as const).map(f => ({
            value: f,
            label: t(`sales.phone.fulfil.${f}`),
          }))}
          selected={fulfil}
          onSelect={setFulfil}
        />
        <UbText variant="fieldLabel" tone="ink2">
          {t('sales.phone.payLabel')}
        </UbText>
        <UbChips<PhoneOrderPay>
          testID="phone-pay"
          chips={PAYS.map(p => ({
            value: p,
            label: t(`sales.phone.pay.${p}`),
          }))}
          selected={pay}
          onSelect={setPay}
        />
        <UbButton
          testID="phone-save"
          fullWidth
          busy={busy}
          onPress={() => void save()}
        >
          {t('sales.phone.save')}
        </UbButton>
      </View>
    );
  })();
  const title = !sheet
    ? ''
    : sheet.kind === 'order'
    ? `${sheet.order.number} · ${sheet.order.party.name}`
    : sheet.kind === 'party'
    ? t('sales.phone.customer')
    : sheet.kind === 'item'
    ? t('sales.cafe.findItem')
    : t('sales.phone.new');

  return (
    <UbScreen
      testID="screen-phone-orders"
      kind="pushed"
      title={t('sales.phone.title')}
      back={{
        label: t('app.common.back'),
        onPress: nav.pop,
        testID: 'phone-back',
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
              <UbButton testID="phone-new" fullWidth onPress={startNew}>
                {t('sales.phone.new')}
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
          {t('sales.phone.subtitle')}
        </UbText>
        <UbSearchInput
          testID="phone-search"
          value={q}
          onChange={setQ}
          placeholder={t('sales.phone.search')}
          clearLabel={t('moneybook.common.close')}
        />
        <UbChips<PhoneOrderStage>
          testID="phone-stage"
          selected={stage}
          onSelect={setStage}
          chips={STAGES.map(s => ({
            value: s,
            label: list
              ? t('sales.repair.chip.withCount', {
                  label: t(`sales.phone.chip.${s}`),
                  count: list.counts[s],
                })
              : t(`sales.phone.chip.${s}`),
          }))}
        />
        {body}
        <UbText variant="caption" tone="muted">
          {t('sales.phone.noAccount')}
        </UbText>
      </ScrollView>
      <UbActionSheet
        open={!!sheet}
        onClose={() => setSheet(null)}
        title={title}
        closeLabel={t('moneybook.common.close')}
      >
        {sheetBody}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  pad: { padding: 16, gap: 12 },
  pair: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  qty: { width: 96 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1 },
});
