/**
 * Dev's `view-model/schemes.ts` — a company scheme on a bill, the twin of the
 * server's `apps/sales/services/schemes.apply`, held to the same
 * `schemeCases.json`. The phone runs it for the new bill's preview only; the
 * server applies the scheme again when the bill is saved. Money is counted in
 * whole paise so no float ever reaches a rupee figure.
 */
export interface SchemeRule {
  readonly code: string;
  readonly rule: 'free' | 'per_unit' | 'percent';
  readonly item_id: string | null;
  readonly buy_qty?: string | null;
  readonly free_qty?: string | null;
  readonly amount?: string | null;
  readonly min_bill?: string | null;
}
export interface SchemeLineInput {
  readonly item_id: string | null;
  readonly qty: string;
  readonly unit_price: string;
  readonly unit_code: string;
  readonly discount_type?: string | null;
}
export interface SchemeDiscount {
  readonly type: 'amount' | 'percent';
  readonly value: string;
  readonly scheme: string;
}
export interface SchemeFreeLine {
  readonly item_id: string;
  readonly qty: string;
  readonly unit_code: string;
  readonly scheme: string;
}

const num = (raw: string | null | undefined): number => (raw && /^-?\d+(\.\d+)?$/.test(raw.trim()) ? Number(raw.trim()) : 0);
/** Rupees × quantity in whole paise, rounded half up as the server's quantize does. */
const paise = (rupees: number, qty = 1): number => Math.round(Number((rupees * 100 * qty).toFixed(6)));
const fixed = (p: number): string => (p / 100).toFixed(2);

export const applySchemes = (
  lines: readonly SchemeLineInput[],
  schemes: readonly SchemeRule[]
): { discounts: (SchemeDiscount | null)[]; free: SchemeFreeLine[] } => {
  const discounts: (SchemeDiscount | null)[] = lines.map(() => null);
  const free: SchemeFreeLine[] = [];
  const ordered = [...schemes].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  for (const scheme of ordered) {
    const item = scheme.item_id;
    const mine = lines.flatMap((line, i) => (item === null || line.item_id === item ? [i] : []));
    const at = (i: number) => lines[i] as SchemeLineInput;
    if (scheme.rule === 'free') {
      const buy = num(scheme.buy_qty);
      const give = num(scheme.free_qty);
      if (!item || buy <= 0 || give <= 0 || mine.length === 0) continue;
      const total = mine.reduce((sum, i) => sum + num(at(i).qty), 0);
      // Whole cases only, never a part of one.
      const qty = Math.floor(Number((total / buy).toFixed(9))) * give;
      if (qty > 0) free.push({ item_id: item, qty: String(qty), unit_code: at(mine[0] as number).unit_code, scheme: scheme.code });
      continue;
    }
    const open = mine.filter((i) => discounts[i] === null && !at(i).discount_type);
    if (scheme.rule === 'per_unit') {
      for (const i of open) {
        const qty = num(at(i).qty);
        const value = paise(num(scheme.amount), qty);
        const cap = paise(num(at(i).unit_price), qty);
        const taken = Math.min(value, cap);
        if (taken > 0) discounts[i] = { type: 'amount', value: fixed(taken), scheme: scheme.code };
      }
    } else if (scheme.rule === 'percent') {
      const pct = num(scheme.amount);
      const base = open.reduce((sum, i) => sum + paise(num(at(i).unit_price), num(at(i).qty)), 0);
      if (pct > 0 && open.length > 0 && base >= paise(num(scheme.min_bill)))
        for (const i of open) discounts[i] = { type: 'percent', value: pct.toFixed(2), scheme: scheme.code };
    }
  }
  return { discounts, free };
};

/** Design pScheme's offer: the nearest percent scheme not yet reached, and what is short. */
export const nearestOffer = (
  lines: readonly SchemeLineInput[],
  schemes: readonly SchemeRule[]
): { scheme: SchemeRule; short: string } | null => {
  let best: { scheme: SchemeRule; short: number } | null = null;
  for (const scheme of schemes) {
    if (scheme.rule !== 'percent') continue;
    const mine = lines.filter((line) => scheme.item_id === null || line.item_id === scheme.item_id);
    if (scheme.item_id && mine.length === 0) continue;
    const base = mine.reduce((sum, line) => sum + paise(num(line.unit_price), num(line.qty)), 0);
    const short = paise(num(scheme.min_bill)) - base;
    if (short <= 0 || base <= 0) continue;
    if (!best || short < best.short) best = { scheme, short };
  }
  return best ? { scheme: best.scheme, short: fixed(best.short) } : null;
};

/** What the preview takes off a line, in paise: an amount, or a percent of the line. */
export const discountPaise = (line: SchemeLineInput, d: SchemeDiscount | null): number => {
  if (!d) return 0;
  if (d.type === 'amount') return paise(num(d.value));
  return Math.round((paise(num(line.unit_price), num(line.qty)) * num(d.value)) / 100);
};
