import { api } from '../../../api/client';

/**
 * Dev's `inventory/api/mastersService.ts` and `view-model/mastersView.ts`
 * (INV-04, 09 §8.5): the two short lists items depend on — categories (a
 * parent and its children, with the items and stock value in each and the GST
 * they usually carry) and units (the standard GST codes, locked, and the
 * shop's own). Create-only, as on the website: there is no rename to promise.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (v == null ? '' : String(v));

export interface MasterUnit {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly allowDecimal: boolean;
  readonly isSystem: boolean;
}
export interface Category {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly itemCount: number;
  readonly stockValue: string | null;
  readonly taxCode: string | null;
  readonly children: readonly Category[];
}

const toUnit = (w: Wire): MasterUnit => ({ id: str(w.id), code: str(w.code), name: str(w.name), allowDecimal: w.allow_decimal === true, isSystem: w.is_system === true });
const toCategory = (w: Wire): Category => ({
  id: str(w.id),
  name: str(w.name),
  parentId: w.parent_id ? str(w.parent_id) : null,
  itemCount: Number(w.item_count) || 0,
  stockValue: w.stock_value == null ? null : str(w.stock_value),
  taxCode: w.tax_code == null ? null : str(w.tax_code),
  children: ((w.children ?? []) as Wire[]).map(toCategory),
});

export const listMasterUnits = async (signal?: AbortSignal): Promise<MasterUnit[]> =>
  (((await api.get('/units', { signal })).data.data ?? []) as Wire[]).map(toUnit);
export const listCategories = async (signal?: AbortSignal): Promise<Category[]> =>
  (((await api.get('/categories', { signal })).data.data ?? []) as Wire[]).map(toCategory);
/** POST /categories — a case-insensitive sibling match answers 200 with the existing row (EC-2). */
export const createCategory = async (name: string, parentId: string | null): Promise<Category> =>
  toCategory((await api.post('/categories', { name, parent_id: parentId })).data.data as Wire);
export const createUnit = async (input: { code: string; name: string; allowDecimal: boolean }): Promise<MasterUnit> =>
  toUnit((await api.post('/units', { code: input.code, name: input.name, allow_decimal: input.allowDecimal })).data.data as Wire);

/** Case and spacing do not make a different name: "Dry  Fruits" is "dry fruits". */
export const masterKey = (value: string): string => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');

/** A parent stays when only a child matches, so the child shows where it lives. */
export const filterCategories = (categories: readonly Category[], query: string): readonly Category[] => {
  const q = masterKey(query);
  if (!q) return categories;
  return categories.flatMap((parent) => {
    if (masterKey(parent.name).includes(q)) return [parent];
    const children = parent.children.filter((c) => masterKey(c.name).includes(q));
    return children.length ? [{ ...parent, children }] : [];
  });
};
export const filterUnits = (units: readonly MasterUnit[], query: string): readonly MasterUnit[] => {
  const q = masterKey(query);
  return q ? units.filter((u) => masterKey(u.code).includes(q) || masterKey(u.name).includes(q)) : units;
};
export const splitUnits = (units: readonly MasterUnit[]) => ({ standard: units.filter((u) => u.isSystem), own: units.filter((u) => !u.isSystem) });

/** "Already exists" beside the new one (same parent): the server would hand the old row back. */
export const categoryExists = (categories: readonly Category[], name: string, parentId: string | null): boolean => {
  const key = masterKey(name);
  if (!key) return false;
  const siblings = parentId ? (categories.find((p) => p.id === parentId)?.children ?? []) : categories;
  return siblings.some((row) => masterKey(row.name) === key);
};
export const unitCodeExists = (units: readonly MasterUnit[], code: string): boolean => {
  const key = masterKey(code);
  return Boolean(key) && units.some((u) => masterKey(u.code) === key);
};
export const UNIT_CODE = /^[A-Za-z0-9]{1,8}$/;
/** What the search box seeds the add form with: a short code, or a name. */
export const unitSeed = (query: string): { code: string; name: string } => {
  const text = query.trim();
  return UNIT_CODE.test(text) ? { code: text.toUpperCase(), name: '' } : { code: '', name: text };
};

/** "GST usually": GST5 reads 5%, the zero-rate kinds keep their own words. */
export const usualGstLabel = (code: string | null, t: (k: string) => string): string => {
  if (!code) return '—';
  const rate = /^GST(\d+(?:\.\d+)?)$/.exec(code);
  if (rate) return `${rate[1]}%`;
  return ['EXEMPT', 'NIL', 'NONGST'].includes(code) ? t(`tax.rate.${code}`) : code;
};

/** Dev's `exportCategories`: every row, parents then their children, as quoted CSV. */
export const categoriesCsv = (categories: readonly Category[], t: (k: string) => string): string => {
  const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const head = (['name', 'items', 'value', 'gst'] as const).map((k) => t(`inventory.masters.category.column.${k}`));
  const body = categories.flatMap((r) => [r, ...r.children]).map((r) => [r.name, String(r.itemCount), r.stockValue ?? '', usualGstLabel(r.taxCode, t)]);
  return [head, ...body].map((line) => line.map(cell).join(',')).join('\r\n');
};
