import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { UbButton, UbChips, UbEmptyState, UbField, UbListRow, UbScreen, UbSearchInput, UbText, UbToggleRow } from '../../../design-system';
import { useScanButton } from '../../../hooks/useScanButton';
import { useTranslation } from '../../../i18n/useTranslation';
import { printHtml } from '../../../native/media';
import { useAppSelector } from '../../../store/hooks';
import { useAppDispatch } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { code128Widths } from '../../../utils/code128';
import { rupees } from '../../../utils/money';
import { useBusinessNav } from '../../business/navigation';
import { listItems } from '../api/itemService';
import type { ItemRow } from '../types';

type Paper = 'roll' | 'sheet';
interface LabelRow { readonly id: string; readonly name: string; readonly code: string; readonly price: string; readonly count: string }

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

/** One label as dev's BarcodeLabel draws it: business, item, Code 128 bars, code · price. Sizes in mm. */
const labelHtml = (business: string, row: LabelRow, showPrice: boolean): string => {
  const widths = code128Widths(row.code);
  const total = widths.reduce((s, w) => s + w, 0);
  let x = 0;
  const bars = widths.map((w, i) => { const r = i % 2 === 0 ? `<rect x="${x}" y="0" width="${w}" height="30"/>` : ''; x += w; return r; }).join('');
  const caption = showPrice && row.price ? `${row.code} · ${row.price}` : row.code;
  return `<div class="l"><b>${esc(business)}</b><span>${esc(row.name)}</span>${total ? `<svg viewBox="0 0 ${total} 30" preserveAspectRatio="none"><g fill="#000">${bars}</g></svg>` : ''}<small>${esc(caption)}</small></div>`;
};

/** The page the printer gets: dev's globals.css label rules, roll (one 50 × 25 mm label a page) or A4 (5 × 13). */
export const labelsPage = (business: string, rows: readonly LabelRow[], paper: Paper, showPrice: boolean): string => {
  const labels = rows.flatMap((r) => Array.from({ length: Math.max(0, Math.round(Number(r.count) || 0)) }, () => labelHtml(business, r, showPrice))).join('');
  const page = paper === 'roll'
    ? '@page{size:50mm 25mm;margin:0}.l{width:50mm;height:25mm;break-after:page;page-break-after:always}'
    : '@page{size:A4;margin:10mm 7mm}.w{display:grid;grid-template-columns:repeat(5,38.1mm);grid-auto-rows:21.2mm;gap:0 2.5mm}.l{width:38.1mm;height:21.2mm;break-inside:avoid}';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}body{font-family:sans-serif;color:#000;background:#fff}
.l{overflow:hidden;padding:1.5mm;display:flex;flex-direction:column;gap:.5mm}
.l b,.l span{font-size:2.6mm;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l small{font-size:2.4mm;line-height:1.2;white-space:nowrap;overflow:hidden}
.l svg{width:100%;height:9mm;flex-shrink:0}${page}</style></head><body><div class="w">${labels}</div></body></html>`;
};

/**
 * Dev's /items/labels (D P2, design D9) on the phone: search or scan items, set
 * how many labels each, choose the 50 × 25 mm roll or an A4 sheet of 65, with
 * or without the price, and print through Android's own print service — any
 * Wi-Fi printer the phone knows, or Save as PDF to print from the computer.
 * The bars are the item's barcode, or its SKU when it has none: either one is
 * what the bill's scan looks up.
 */
export function PrintLabelsScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const nav = useBusinessNav();
  const dispatch = useAppDispatch();
  const business = useAppSelector((s) => s.auth.session?.tenants.find((x) => x.id === s.auth.session?.activeTenantId)?.name ?? '');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<readonly ItemRow[]>([]);
  const [rows, setRows] = useState<readonly LabelRow[]>([]);
  const [paper, setPaper] = useState<Paper>('roll');
  const [showPrice, setShowPrice] = useState(true);
  const [busy, setBusy] = useState(false);
  const scan = useScanButton(setQ, 'labels-scan');

  useEffect(() => {
    if (!q.trim()) { setFound([]); return undefined; }
    const c = new AbortController();
    const timer = setTimeout(() => listItems({ q: q.trim(), tab: 'all', page: 1 }, c.signal).then((p) => setFound(p.rows), () => undefined), 250);
    return () => { clearTimeout(timer); c.abort(); };
  }, [q]);

  const add = (item: ItemRow) => {
    setRows((r) => (r.some((x) => x.id === item.id) ? r : [...r, { id: item.id, name: item.name, code: item.barcode || item.sku, price: rupees(item.sellingPrice), count: '1' }]));
    setQ('');
  };
  const total = useMemo(() => rows.reduce((s, r) => s + (Math.round(Number(r.count)) || 0), 0), [rows]);

  const print = async () => {
    setBusy(true);
    try {
      const ok = await printHtml(labelsPage(business, rows, paper, showPrice), t('items.labels.title'), paper === 'roll' ? 'labels50' : 'a4');
      if (!ok) dispatch(snackbarShown({ message: t('app.common.tryAgain') }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <UbScreen testID="screen-print-labels" kind="pushed" title={t('items.labels.title')} back={{ label: t('app.common.back'), onPress: nav.pop, testID: 'labels-back' }}
      footer={rows.length ? <View style={styles.footer}><UbButton testID="labels-print" fullWidth busy={busy} disabled={!total} onPress={() => void print()}>{t('items.labels.print', { count: total })}</UbButton></View> : undefined}>
      <ScrollView overScrollMode="never" contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
        <UbSearchInput testID="labels-search" value={q} onChange={setQ} placeholder={t('items.labels.search')} clearLabel={t('moneybook.common.close')} scan={scan} />
        {found.length ? (
          <View>
            {found.slice(0, 8).map((f, i) => (
              <UbListRow key={f.id} testID="labels-found" title={f.name} sub={f.barcode || f.sku} amount={rupees(f.sellingPrice)} first={i === 0} last={i === Math.min(found.length, 8) - 1} onPress={() => add(f)} />
            ))}
          </View>
        ) : null}
        {rows.length ? (
          <>
            {rows.map((r) => (
              <View key={r.id} style={styles.row} testID="labels-row">
                <View style={styles.grow}>
                  <UbText variant="rowTitle" numberOfLines={2}>{r.name}</UbText>
                  <UbText variant="caption" tone="ink2">{showPrice ? t('items.labels.priceHint', { price: r.price }) : r.code}</UbText>
                </View>
                <View style={styles.count}>
                  <UbField testID="labels-count" label={t('items.labels.countOf', { name: '' }).replace(/[,\s]+$/, '')} value={r.count} keyboardType="number-pad" maxLength={3}
                    onChangeText={(x) => /^\d{0,3}$/.test(x) && setRows((all) => all.map((y) => (y.id === r.id ? { ...y, count: x } : y)))} />
                </View>
              </View>
            ))}
            <UbText variant="fieldLabel" tone="ink2">{t('items.labels.size')}</UbText>
            <UbChips<Paper> testID="labels-paper" selected={paper} onSelect={setPaper} chips={[{ value: 'roll', label: t('items.labels.roll') }, { value: 'sheet', label: t('items.labels.sheet') }]} />
            <UbToggleRow testID="labels-price" label={t('items.labels.showPrice')} value={showPrice} onChange={setShowPrice} />
          </>
        ) : !q.trim() ? (
          <UbEmptyState testID="labels-empty" icon="bill" title={t('items.labels.empty.title')} description={t('items.labels.empty.body')} />
        ) : null}
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  count: { width: 96 },
  footer: { padding: 16 },
});
