import { api } from '../../../api/client';
import type { TranslateFn } from '../../../i18n/useTranslation';

/** Dev's `priceListService.ts`: lists with a percentage rule and pinned rates. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export interface PriceList {
  readonly id: string;
  readonly name: string;
  readonly adjustPercent: string;
  readonly rateCount: number;
  readonly partyCount: number;
}
export interface PinnedRate {
  readonly itemId: string;
  readonly name: string;
  readonly unitCode: string;
  readonly sellingPrice: string;
  readonly rate: string;
}
const toList = (r: Wire): PriceList => ({ id: s(r.id), name: s(r.name), adjustPercent: s(r.adjust_percent) || '0', rateCount: Number(r.rate_count ?? 0), partyCount: Number(r.party_count ?? 0) });

export const listPriceLists = async (signal?: AbortSignal): Promise<PriceList[]> => (((await api.get('/price-lists', { signal })).data.data ?? []) as Wire[]).map(toList);
const body = (name: string, pct: string) => ({ name: name.trim(), adjust_percent: pct.trim() || '0' });
export const createPriceList = async (name: string, pct: string): Promise<PriceList> => toList((await api.post('/price-lists', body(name, pct))).data.data as Wire);
export const updatePriceList = async (id: string, name: string, pct: string): Promise<PriceList> => toList((await api.patch(`/price-lists/${encodeURIComponent(id)}`, body(name, pct))).data.data as Wire);
export const deletePriceList = async (id: string): Promise<void> => {
  await api.delete(`/price-lists/${encodeURIComponent(id)}`);
};
export const getPriceList = async (id: string, signal?: AbortSignal): Promise<{ list: PriceList; rates: PinnedRate[] }> => {
  const d = (await api.get(`/price-lists/${encodeURIComponent(id)}/rates`, { signal })).data.data as Wire;
  return {
    list: toList(d),
    rates: ((d.rates ?? []) as Wire[]).map((r) => {
      const it = r.item as Wire;
      return { itemId: s(it.id), name: s(it.name), unitCode: s(it.unit_code), sellingPrice: s(r.selling_price), rate: s(r.rate) };
    }),
  };
};
/** Pin an item's exact rate on the list; `null` removes the pin. */
export const setPinnedRate = async (listId: string, itemId: string, rate: string | null): Promise<void> => {
  await api.put(`/price-lists/${encodeURIComponent(listId)}/rate`, { item_id: itemId, rate });
};

/** Dev's rule words: "5% below usual price", "10% above usual price", "Usual price". */
export const ruleText = (pct: string, t: TranslateFn): string => {
  const n = Number(pct);
  if (!n) return t('priceLists.rule.same');
  const shown = String(Math.abs(n)).replace(/\.0+$/, '');
  return t(n < 0 ? 'priceLists.rule.below' : 'priceLists.rule.above', { pct: shown });
};
/** Dev's check: a percentage between -100 and 1000, or empty. */
export const PERCENT = /^-?\d{0,4}(\.\d{0,2})?$/;
export const percentOk = (v: string): boolean => !v.trim() || (/^-?\d+(\.\d{1,2})?$/.test(v.trim()) && Number(v) >= -100 && Number(v) <= 1000);
