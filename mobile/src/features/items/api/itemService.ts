import { api } from '../../../api/client';
import type { AdjustReason, Item, ItemFormValues, ItemPage, ItemRow, Movement, StockTab, TaxRate, Unit } from '../types';

/**
 * The Business app's items — the web's `itemService.ts` and `stockService.ts`,
 * the same endpoints and bodies: `/items` with the stock tab and its counts,
 * one item with its recent movements, create/edit (PATCH carries `version`),
 * archive/restore, and a one-line stock adjustment.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);

export const ITEM_PATHS = {
  LIST: '/items',
  ONE: (id: string) => `/items/${id}`,
  ARCHIVE: (id: string) => `/items/${id}/archive`,
  RESTORE: (id: string) => `/items/${id}/restore`,
  UNITS: '/units',
  TAX_RATES: '/taxes/rates',
  ADJUST: '/stock-adjustments',
} as const;

const STOCK_PARAM: Readonly<Record<StockTab, string | undefined>> = { all: undefined, in: 'in', low: 'low', out: 'out' };

const toRow = (w: Wire): ItemRow => {
  const unit = (w.unit ?? {}) as Wire;
  return {
    id: str(w.id),
    name: str(w.name),
    sku: str(w.sku),
    barcode: w.barcode ? str(w.barcode) : null,
    itemType: w.item_type === 'service' ? 'service' : 'goods',
    unitCode: str(unit.code),
    sellingPrice: str(w.selling_price) || '0.00',
    taxCode: str(w.tax_code),
    trackStock: w.track_stock === true,
    onHand: strOrNull(w.on_hand),
    stockStatus: w.stock_status === 'ok' || w.stock_status === 'low' || w.stock_status === 'out' ? w.stock_status : null,
  };
};

/** The list's query string — also what Export sends (IMP-02). */
export const itemListParams = (query: { q: string; tab: StockTab; page: number }) => ({ q: query.q || undefined, stock: STOCK_PARAM[query.tab], status: 'active', ordering: 'name', page: query.page, page_size: 25 });

export const listItems = async (query: { q: string; tab: StockTab; page: number }, signal?: AbortSignal): Promise<ItemPage> => {
  const { data } = await api.get(ITEM_PATHS.LIST, {
    signal,
    params: itemListParams(query),
  });
  const meta = (data.meta ?? {}) as Wire;
  const totals = (meta.totals ?? {}) as Wire;
  const counts = (meta.counts ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toRow),
    page: Number(meta.page) || query.page,
    totalPages: Number(meta.total_pages) || 1,
    totals: { items: Number(totals.items) || 0, stockValue: strOrNull(totals.stock_value) },
    counts: { all: Number(counts.all) || 0, in: Number(counts.in) || 0, low: Number(counts.low) || 0, out: Number(counts.out) || 0 },
  };
};

const toMovement = (w: Wire): Movement => ({
  id: str(w.id),
  movementDate: str(w.movement_date),
  movementType: str(w.movement_type),
  qty: str(w.qty) || '0',
  onHandAfter: str(w.on_hand_after) || '0',
  reason: strOrNull(w.reason),
  sourceNumber: strOrNull(((w.source ?? {}) as Wire).number),
});

const toItem = (w: Wire): Item => {
  const unit = (w.unit ?? {}) as Wire;
  const tax = (w.tax_rate ?? null) as Wire | null;
  return {
    ...toRow(w),
    unit: { id: str(unit.id), code: str(unit.code), name: str(unit.name), allowDecimal: unit.allow_decimal === true },
    purchasePrice: strOrNull(w.purchase_price),
    avgCost: strOrNull(w.avg_cost),
    stockValue: strOrNull(w.stock_value),
    reorderPoint: strOrNull(w.reorder_point),
    taxName: tax ? str(tax.name) : str(w.tax_code),
    hsnSac: strOrNull(w.hsn_sac),
    taxInclusiveSelling: w.tax_inclusive_selling === true,
    status: w.status === 'archived' ? 'archived' : 'active',
    version: Number(w.version) || 1,
    movements: ((w.movements_recent ?? []) as Wire[]).map(toMovement),
  };
};

export const getItem = async (id: string, signal?: AbortSignal): Promise<Item> => {
  const { data } = await api.get(ITEM_PATHS.ONE(id), { signal });
  return toItem(data.data as Wire);
};

export const listUnits = async (): Promise<Unit[]> => {
  const { data } = await api.get(ITEM_PATHS.UNITS);
  return ((data.data ?? []) as Wire[]).map((u) => ({ id: str(u.id), code: str(u.code), name: str(u.name), allowDecimal: u.allow_decimal === true }));
};

export const listTaxRates = async (): Promise<TaxRate[]> => {
  const { data } = await api.get(ITEM_PATHS.TAX_RATES);
  return ((data.data ?? []) as Wire[]).map((r) => ({ code: str(r.code), name: str(r.name), rate: str(r.rate) }));
};

/** The web's `toItemBody`: a service tracks no stock; opening stock only on create. */
export const toItemBody = (v: ItemFormValues, withOpening: boolean): Record<string, unknown> => {
  const track = v.itemType === 'goods' && v.trackStock;
  return {
    name: v.name.trim(),
    item_type: v.itemType,
    unit_id: v.unitId,
    tax_code: v.taxCode,
    tax_inclusive_selling: v.taxInclusiveSelling,
    selling_price: v.sellingPrice || '0',
    purchase_price: v.purchasePrice || '0',
    track_stock: track,
    reorder_point: track ? v.reorderPoint || null : null,
    ...(withOpening && track && v.openingQty ? { opening_stock: { qty: v.openingQty, unit_cost: v.purchasePrice || null } } : {}),
  };
};

export const createItem = async (v: ItemFormValues, key: string): Promise<Item> => {
  const { data } = await api.post(ITEM_PATHS.LIST, toItemBody(v, true), { headers: { 'Idempotency-Key': key } });
  return toItem(data.data as Wire);
};

export const updateItem = async (id: string, v: ItemFormValues, version: number): Promise<Item> => {
  const { data } = await api.patch(ITEM_PATHS.ONE(id), { ...toItemBody(v, false), version });
  return toItem(data.data as Wire);
};

export const setArchived = async (id: string, archived: boolean): Promise<Item> => {
  const { data } = await api.post(archived ? ITEM_PATHS.ARCHIVE(id) : ITEM_PATHS.RESTORE(id), {});
  return toItem(data.data as Wire);
};

/** POST /stock-adjustments with one line: the signed quantity, a cost only for stock in. */
export const postAdjustment = async (
  input: { itemId: string; qty: string; reason: AdjustReason; note: string; date: string; unitCost: string | null },
  key: string
): Promise<string> => {
  const { data } = await api.post(
    ITEM_PATHS.ADJUST,
    {
      adjustment_date: input.date,
      location_id: null,
      reason: input.reason,
      note: input.note.trim(),
      lines: [{ item_id: input.itemId, qty: input.qty, unit_cost: input.qty.startsWith('-') ? null : input.unitCost }],
    },
    { headers: { 'Idempotency-Key': key } }
  );
  return str((data.data as Wire).number);
};
