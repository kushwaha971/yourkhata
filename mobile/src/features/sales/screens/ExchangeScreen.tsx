import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbField, UbListRow, UbQtyDock, UbScreen, UbSearchInput, UbSection, UbSkeleton, UbText, UbTiles } from '../../../design-system';
import { api, toApiError } from '../../../api/client';
import { useScanButton } from '../../../hooks/useScanButton';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { formatInr, rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { getBill, newKey, searchItems } from '../api/salesService';
import type { Bill, SellItem } from '../types';
import { qtyText } from '../view-model/billDisplay';
import { returnLeft } from './ReturnItemsSheet';

/** Dev's `exchangeService.ts` (G6): the server's own figures, and the one call that makes the credit note and the bill together. */
export interface ExchangeBody {
  readonly against_id: string;
  readonly customer?: { readonly name: string; readonly mobile: string };
  readonly returns: readonly { readonly against_line_id: string; readonly qty: string }[];
  readonly lines: readonly { readonly item_id: string; readonly qty: string }[];
}
interface Figures {
  readonly goes_out: string;
  readonly comes_back: string;
  readonly to_pay: string;
  readonly credit_left: string;
}
const previewExchange = async (body: ExchangeBody, signal?: AbortSignal): Promise<Figures> => (await api.post('/sales/exchanges/preview', body, { signal })).data.data as Figures;
const makeExchange = async (body: ExchangeBody, key: string): Promise<{ invoice: { id: string; number: string }; credit_note: { id: string; number: string } }> =>
  (await api.post('/sales/exchanges', body, { headers: { 'Idempotency-Key': key } })).data.data;

const MOBILE = /^[6-9]\d{9}$/;

/**
 * Exchange at the counter, dev's `/sales/exchange?against=` (G6): tick what
 * comes back from the old bill, pick what goes out, and they pay only the
 * difference. A quick-sale bill asks who the customer is, so any credit left
 * stays in their name. Every figure is the server's preview, from the same
 * code Done runs; Done is keyed once per set of choices, so a double tap is
 * one exchange.
 */
export function ExchangeScreen({ id }: Readonly<{ id: string }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const nav = useBusinessNav();
  const [bill, setBill] = useState<Bill | null>(null);
  const [failed, setFailed] = useState(false);
  const [back, setBack] = useState<Record<string, number>>({});
  const [out, setOut] = useState<{ item: SellItem; qty: number }[]>([]);
  const [picked, setPicked] = useState<{ item: SellItem; qty: number } | null>(null);
  const [q, setQ] = useState('');
  const scan = useScanButton(setQ, 'exchange-scan');
  const [found, setFound] = useState<SellItem[]>([]);
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [figures, setFigures] = useState<Figures | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const key = useRef<{ body: string; value: string } | null>(null);

  useEffect(() => {
    const c = new AbortController();
    getBill(id, c.signal)
      .then(setBill)
      .catch(() => !c.signal.aborted && setFailed(true));
    return () => c.abort();
  }, [id]);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => searchItems(q.trim(), c.signal).then(setFound).catch(() => undefined), q ? 300 : 0);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [q]);

  const walkIn = !!bill && !bill.partyId;
  const body = useMemo<ExchangeBody | null>(() => {
    if (!bill) return null;
    const returns = bill.lines.filter((l) => (back[l.id] ?? 0) > 0).map((l) => ({ against_line_id: l.id, qty: String(back[l.id]) }));
    return {
      against_id: bill.id,
      ...(walkIn ? { customer: { name: name.trim(), mobile: mobile.trim() ? `+91${mobile.trim()}` : '' } } : {}),
      returns,
      lines: out.map((o) => ({ item_id: o.item.id, qty: String(o.qty) })),
    };
  }, [bill, back, out, walkIn, name, mobile]);
  const ready = !!body && body.returns.length > 0 && body.lines.length > 0 && (!walkIn || (name.trim().length > 0 && MOBILE.test(mobile.trim())));

  // The server's figures for what is chosen now (250 ms settle), never a second sum here.
  useEffect(() => {
    if (!body || !body.returns.length || !body.lines.length) return setFigures(null);
    const c = new AbortController();
    const timer = setTimeout(() => {
      previewExchange({ ...body, customer: undefined }, c.signal)
        .then(setFigures)
        .catch(() => undefined);
    }, 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [body]);

  const done = async () => {
    if (!body || !ready || busy) return;
    const text = JSON.stringify(body);
    if (key.current?.body !== text) key.current = { body: text, value: newKey() };
    setBusy(true);
    setError(null);
    try {
      const made = await makeExchange(body, key.current.value);
      dispatch(snackbarShown({ message: t('sales.exchange.made', { note: made.credit_note.number, bill: made.invoice.number }) }));
      nav.replace({ name: 'bill', id: made.invoice.id });
    } catch (thrown) {
      const e = toApiError(thrown);
      setError(e.status === 0 ? t('common.network.offline') : e.message || t('app.common.errorBody'));
    } finally {
      setBusy(false);
    }
  };

  const commit = () => {
    if (!picked) return;
    setOut((os) => {
      const rest = os.filter((o) => o.item.id !== picked.item.id);
      return picked.qty > 0 ? [...rest, picked] : rest;
    });
    setPicked(null);
    setQ('');
  };
  const inOut = picked ? out.some((o) => o.item.id === picked.item.id) : false;

  const footer = picked ? (
    <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
      <UbQtyDock
        testID="exchange-dock"
        qty={qtyText(picked.qty)}
        lessLabel={t('app.sales.less')}
        moreLabel={t('app.sales.more')}
        onLess={() => setPicked((p) => (p ? { ...p, qty: Math.max(inOut ? 0 : 1, p.qty - 1) } : p))}
        onMore={() => setPicked((p) => (p ? { ...p, qty: p.qty + 1 } : p))}
        action={{ label: t(inOut ? (picked.qty === 0 ? 'app.sales.remove' : 'app.sales.update') : 'app.sales.addToBill'), onPress: commit, testID: 'exchange-dock-add' }}
      />
    </View>
  ) : bill ? (
    <View style={[styles.foot, { backgroundColor: colours.surface, borderTopColor: colours.line }]}>
      {error ? (
        <UbText testID="exchange-error" variant="caption" tone="give" accessibilityLiveRegion="polite">
          {error}
        </UbText>
      ) : null}
      <UbButton testID="exchange-done" fullWidth busy={busy} disabled={!ready} onPress={() => void done()}>
        {figures && Number(figures.to_pay) > 0 ? `${t('sales.exchange.done')} · ${t('sales.exchange.toPay')} ${rupees(figures.to_pay)}` : t('sales.exchange.done')}
      </UbButton>
    </View>
  ) : undefined;

  const content = (() => {
    if (failed)
      return <UbEmptyState testID="exchange-failed" icon="wifi" tone="give" alert title={t('sales.exchange.failed')} />;
    if (!bill) return <UbSkeleton count={5} label={t('app.common.loading')} />;
    const lines = bill.lines.map((l) => ({ line: l, left: Number(returnLeft(l)) }));
    return (
      <>
        <UbText testID="exchange-against" variant="body" tone="ink2">
          {t('sales.exchange.against', { number: bill.number, name: bill.partyName || t('app.sales.walkIn') })}
        </UbText>
        <UbSection testID="exchange-back" head={`${t('sales.exchange.back')} · ${t('sales.exchange.backHint')}`}>
          {lines.every((x) => x.left <= 0) ? (
            <UbText variant="caption" tone="muted">{t('sales.exchange.noneLeft')}</UbText>
          ) : (
            lines.map(({ line, left }, i) => {
              const n = back[line.id] ?? 0;
              return (
                <UbListRow
                  key={line.id}
                  testID="exchange-back-line"
                  title={line.description}
                  sub={`${qtyText(n)} / ${qtyText(left)} ${line.unitCode} · ${formatInr(line.unitPrice)}`}
                  first={i === 0}
                  last={i === lines.length - 1}
                  trailing={
                    left > 0 ? (
                      <View style={styles.steps}>
                        <UbButton testID="exchange-back-less" variant="outline" disabled={n <= 0} onPress={() => setBack((b) => ({ ...b, [line.id]: Math.max(0, n - 1) }))}>
                          −
                        </UbButton>
                        <UbButton testID="exchange-back-more" variant="outline" disabled={n >= left} onPress={() => setBack((b) => ({ ...b, [line.id]: Math.min(left, n + 1) }))}>
                          +
                        </UbButton>
                      </View>
                    ) : undefined
                  }
                  accessibilityLabel={t('sales.exchange.howMany', { name: line.description })}
                />
              );
            })
          )}
        </UbSection>
        <UbSection testID="exchange-out" head={t('sales.exchange.out')}>
          {out.length ? (
            out.map((o, i) => (
              <UbListRow
                key={o.item.id}
                testID="exchange-out-line"
                title={o.item.name}
                sub={`${qtyText(o.qty)} × ${formatInr(o.item.sellingPrice)}`}
                first={i === 0}
                last={i === out.length - 1}
                onPress={() => setPicked({ ...o })}
              />
            ))
          ) : (
            <UbText variant="caption" tone="muted">{t('sales.exchange.empty')}</UbText>
          )}
          <UbSearchInput testID="exchange-search" value={q} onChange={setQ} scan={scan} placeholder={t('sales.exchange.scan')} clearLabel={t('moneybook.common.close')} />
          {q || !out.length
            ? found.slice(0, 8).map((item, i, all) => (
                <UbListRow key={item.id} testID="exchange-item" icon="box" title={item.name} sub={formatInr(item.sellingPrice)} first={i === 0} last={i === all.length - 1} onPress={() => setPicked({ item, qty: out.find((o) => o.item.id === item.id)?.qty ?? 1 })} />
              ))
            : null}
        </UbSection>
        {walkIn ? (
          <UbSection testID="exchange-customer" head={t('sales.exchange.customer')}>
            <UbText variant="caption" tone="muted">{t('sales.exchange.customerHint')}</UbText>
            <UbField testID="exchange-name" label={t('sales.exchange.customerName')} value={name} onChangeText={setName} maxLength={80} />
            <UbField testID="exchange-mobile" label={t('sales.exchange.customerMobile')} value={mobile} keyboardType="number-pad" maxLength={10} onChangeText={(x) => setMobile(x.replace(/\D/g, ''))} />
          </UbSection>
        ) : null}
        {figures ? (
          <>
            <UbTiles
              testID="exchange-figures"
              tiles={[
                { label: t('sales.exchange.goesOut'), value: rupees(figures.goes_out), tone: 'ink' },
                { label: t('sales.exchange.comesBack'), value: rupees(figures.comes_back), tone: 'teal' },
              ]}
            />
            <UbText testID="exchange-to-pay" variant="rowTitle">
              {Number(figures.to_pay) > 0 ? `${t('sales.exchange.toPay')} ${rupees(figures.to_pay)}` : t('sales.exchange.nothing')}
            </UbText>
            {Number(figures.credit_left) > 0 ? (
              <UbText testID="exchange-credit-left" variant="caption" tone="ink2">
                {t('sales.exchange.creditLeft', { amount: rupees(figures.credit_left) })}
              </UbText>
            ) : null}
          </>
        ) : null}
        <UbText variant="caption" tone="muted">{t('sales.exchange.stockNote')}</UbText>
      </>
    );
  })();

  return (
    <UbScreen testID="screen-exchange" kind="pushed" title={t('sales.exchange.title')} back={{ label: t('app.entry.close'), onPress: nav.pop, close: true, testID: 'exchange-close' }} footer={footer}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        {content}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 8, gap: 12, flexGrow: 1 },
  foot: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, gap: 8 },
  steps: { flexDirection: 'row', gap: 8 },
});
