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

/** The list's query string — also what Export sends (IMP-02). */
export const flowListParams = (q: { tab: string; dateFrom: string; dateTo: string; q: string; page: number }) => ({ tab: q.tab !== 'all' ? q.tab : undefined, date_from: q.dateFrom || undefined, date_to: q.dateTo || undefined, q: q.q.trim() || undefined, page: q.page > 1 ? q.page : undefined });

export const listFlow = async (
  kind: FlowKind,
  q: { tab: string; dateFrom: string; dateTo: string; q: string; page: number },
  signal?: AbortSignal
): Promise<FlowPage> => {
  const { data } = await api.get(FLOW_PATH[kind], {
    signal,
    params: flowListParams(q),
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

/**
 * A new estimate, sales order or challan, written the web's way (`createEstimate`):
 * the invoice's draft body on the kind's own route. The SERVER prices it; the
 * draft key is minted once per document so a retry after a lost answer finds
 * the same draft, never a second.
 */
export const createFlowDraft = async (
  kind: Exclude<FlowKind, 'credit_note'>,
  input: { partyId: string | null; lines: readonly { itemId: string; qty: string }[]; date: string; draftKey: string }
): Promise<{ id: string; number: string; total: string }> => {
  const { data } = await api.post(FLOW_PATH[kind], {
    client_draft_key: input.draftKey,
    party_id: input.partyId,
    document_date: input.date,
    lines: input.lines.map((l) => ({ item_id: l.itemId, qty: l.qty })),
  });
  const w = (data.data ?? {}) as Wire;
  return { id: String(w.id), number: String(w.number ?? w.document_number ?? ''), total: String(w.grand_total ?? '0') };
};

export const CREDIT_NOTE_REASONS = ['sales_return', 'post_sale_discount', 'rate_correction', 'qty_correction', 'deficiency', 'other'] as const;
export type CreditNoteReason = (typeof CREDIT_NOTE_REASONS)[number];

export interface CreditNoteInput {
  readonly billId: string;
  readonly date: string;
  readonly reason: CreditNoteReason;
  readonly reasonNote: string;
  readonly restock: boolean;
  readonly lines: readonly { againstLineId: string; qty: string }[];
}

const creditBody = (input: CreditNoteInput, settlement: 'hold_advance' | 'refund') => ({
  against_id: input.billId,
  document_date: input.date,
  reason: input.reason,
  reason_note: input.reasonNote.trim(),
  restock: input.restock,
  settlement,
  lines: input.lines.map((l) => ({ against_line_id: l.againstLineId, qty: l.qty })),
});

/** Kept on the credit: written and issued in one request (`?issue=true`), as the web does. */
export const issueCreditHeld = async (input: CreditNoteInput, key: string): Promise<{ id: string; total: string }> => {
  const { data } = await api.post(`${FLOW_PATH.credit_note}?issue=true`, creditBody(input, 'hold_advance'), { headers: { 'Idempotency-Key': key } });
  const w = (data.data ?? {}) as Wire;
  return { id: String(w.id), total: String(w.grand_total ?? '0') };
};

/**
 * Money handed back: the web prices the refund with its own tax engine; the
 * phone has none, so the SERVER prices a draft first and the refund is what
 * the bill's own due does not absorb (a refund of money never received would
 * be a gift). `draft` is reused on a retry so a lost answer never makes two.
 */
export const draftCreditNote = async (input: CreditNoteInput): Promise<{ id: string; version: number | null; total: string }> => {
  const { data } = await api.post(FLOW_PATH.credit_note, creditBody(input, 'refund'));
  const w = (data.data ?? {}) as Wire;
  return { id: String(w.id), version: typeof w.version === 'number' ? w.version : null, total: String(w.grand_total ?? '0') };
};
export const issueCreditRefund = async (draft: { id: string; version: number | null }, refund: { date: string; amount: string }, key: string): Promise<void> => {
  const path = `${FLOW_PATH.credit_note}/${encodeURIComponent(draft.id)}`;
  let version = draft.version;
  if (!(Number(refund.amount) > 0)) {
    // The bill's due took it all: nothing to hand back, so the rest is held (the server refuses an empty refund).
    const { data } = await api.patch(path, { settlement: 'hold_advance', ...(version !== null ? { version } : {}) });
    const w = (data.data ?? {}) as Wire;
    version = typeof w.version === 'number' ? w.version : null;
  }
  await api.post(
    `${path}/issue`,
    {
      ...(version !== null ? { version } : {}),
      ...(Number(refund.amount) > 0 ? { refund: { payment_date: refund.date, mode_breakup: [{ mode: 'cash', amount: refund.amount }] } } : {}),
    },
    { headers: { 'Idempotency-Key': key } }
  );
};
/** BR-3: first against the bill's own due, the rest refunded. */
export const refundLeft = (total: string, due: string): string => {
  const t = Math.round(Number(total) * 100);
  const d = Math.round(Number(due) * 100);
  return (Math.max(0, t - Math.min(t, d)) / 100).toFixed(2);
};
