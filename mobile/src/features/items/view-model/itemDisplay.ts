import type { Tone } from '../../../theme';
import type { Movement, StockStatus } from '../types';

/** The web's `StockBadge`: which words and which tone a stock state carries. */
export const stockBadge = (status: StockStatus, onHand: string | null): { key: string; tone: 'get' | 'warn' | 'give'; vars?: Record<string, string> } | null => {
  if (status === 'out') return Number(onHand) < 0 ? { key: 'items.stock.outNegative', tone: 'give', vars: { qty: qtyText(onHand ?? '0') } } : { key: 'items.stock.out', tone: 'give' };
  if (status === 'low') return { key: 'items.stock.low', tone: 'warn' };
  if (status === 'ok') return { key: 'items.stock.in', tone: 'get' };
  return null;
};

/** A quantity without trailing zeros: "40.000" → "40", "1.250" → "1.25". */
export const qtyText = (qty: string): string => {
  const n = Number(qty);
  return Number.isFinite(n) ? String(Number(n.toFixed(3))) : qty;
};

const KNOWN = new Set([
  'adjust_in', 'adjust_out', 'opening', 'purchase_in', 'purchase_return_out', 'reversal', 'sale_out', 'sale_return_in',
  'stocktake_in', 'stocktake_out', 'transfer_in', 'transfer_out',
]);
export const movementKey = (m: Movement): string => `inventory.movement.type.${KNOWN.has(m.movementType) ? m.movementType : 'unknown'}`;
export const movementTone = (m: Movement): Tone => (m.qty.startsWith('-') ? 'give' : 'get');
