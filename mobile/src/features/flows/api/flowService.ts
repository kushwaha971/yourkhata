import { api } from '../../../api/client';
import { toBill, toRow } from '../../sales/api/salesService';
import type { Bill, BillRow } from '../../sales/types';

/**
 * The web's `estimateService.ts` for the four documents that share one list
 * and one detail (SalesFlowListPageContent): estimates, credit notes, sales
 * orders and delivery challans — the same paths, tabs and moves.
 */
type Wire = Readonly<Record<string, unknown>>;
export type FlowKind = 'estimate' | 'credit_note' | 'sales_order' | 'delivery_challan';
export type FlowMove = 'sent' | 'accepted' | 'rejected' | 'confirm' | 'cancel' | 'issue' | 'void';

export const FLOW_PATH: Readonly<Record<FlowKind, string>> = {
  estimate: '/sales/estimates',
  credit_note: '/sales/credit-notes',
  sales_order: '/sales/orders',
  delivery_challan: '/sales/delivery-challans',
};
/** The web's `COPY`: each kind's words live under one namespace. */
export const FLOW_NS: Readonly<Record<FlowKind, string>> = {
  estimate: 'sales.estimate',
  credit_note: 'sales.creditNote',
  sales_order: 'sales.order',
  delivery_challan: 'sales.challan',
};
export const FLOW_STAT: Readonly<Record<FlowKind, string>> = {
  estimate: 'sales.estimate.totalQuoted',
  credit_note: 'sales.creditNote.totalCredited',
  sales_order: 'sales.order.totalOrdered',
  delivery_challan: 'sales.challan.totalSent',
};
export const FLOW_TABS: Readonly<Record<FlowKind, readonly string[]>> = {
  estimate: ['all', 'draft', 'sent', 'accepted', 'expired', 'converted'],
  credit_note: ['all', 'open', 'applied', 'draft', 'void'],
  sales_order: ['all', 'open', 'draft', 'converted', 'cancelled'],
  delivery_challan: ['all', 'issued', 'draft', 'converted', 'void'],
};

export interface FlowPage {
  readonly rows: BillRow[];
  readonly page: number;
  readonly totalPages: number;
  readonly count: number;
  readonly grandTotal: string;
  readonly tabs: Readonly<Record<string, number>>;
}

export const listFlow = async (
  kind: FlowKind,
  q: { tab: string; dateFrom: string; dateTo: string; q: string; page: number },
  signal?: AbortSignal
): Promise<FlowPage> => {
  const { data } = await api.get(FLOW_PATH[kind], {
    signal,
    params: { tab: q.tab !== 'all' ? q.tab : undefined, date_from: q.dateFrom || undefined, date_to: q.dateTo || undefined, q: q.q.trim() || undefined, page: q.page > 1 ? q.page : undefined },
  });
  const meta = (data.meta ?? {}) as Wire;
  const totals = (meta.totals ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toRow),
    page: Number(meta.page) || q.page,
    totalPages: Number(meta.total_pages) || 1,
    count: Number(totals.count ?? meta.total) || 0,
    grandTotal: String(totals.grand_total ?? '0.00'),
    tabs: (meta.tabs ?? {}) as Record<string, number>,
  };
};

export const getFlow = async (kind: FlowKind, id: string, signal?: AbortSignal): Promise<Bill & { version: number | null; convertedTo: { id: string; number: string } | null }> => {
  const { data } = await api.get(`${FLOW_PATH[kind]}/${encodeURIComponent(id)}`, { signal });
  const w = data.data as Wire;
  const links = (w.links ?? {}) as Wire;
  const to = (links.converted_to ?? null) as Wire | null;
  return { ...toBill(w), version: typeof w.version === 'number' ? w.version : null, convertedTo: to ? { id: String(to.id), number: String(to.number ?? '') } : null };
};

/** The web's `moveEstimate`: estimates move, orders confirm/cancel, challans issue/void; a reason travels as `reason` on cancel/void, else `note`. */
export const moveFlow = async (kind: FlowKind, id: string, move: FlowMove, note?: string, version?: number | null): Promise<void> => {
  const body: Record<string, unknown> = {};
  if (version != null) body.version = version;
  if (note) body[move === 'cancel' || move === 'void' ? 'reason' : 'note'] = note;
  const base = `${FLOW_PATH[kind]}/${encodeURIComponent(id)}`;
  await api.post(kind === 'estimate' ? `${base}/mark-${move}` : kind === 'credit_note' ? `${base}/void` : `${base}/${move}`, body);
};

/** Convert to a draft invoice (FR-6); answers with the invoice. */
export const convertFlow = async (kind: FlowKind, id: string): Promise<{ id: string; number: string }> => {
  const { data } = await api.post(`${FLOW_PATH[kind]}/${encodeURIComponent(id)}/convert`, {});
  const w = data.data as Wire;
  return { id: String(w.id), number: String(w.number ?? '') };
};
