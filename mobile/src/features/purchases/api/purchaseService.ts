import { api } from '../../../api/client';

/**
 * Dev's `purchaseBillService.ts` for the phone: the three purchase lists
 * (bills, orders, debit notes) on their own paths and tabs, one bill, paying
 * a supplier against it (`purchase_document`), and voiding with a reason.
 */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));
const sn = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export type PurchaseKind = 'purchase_bill' | 'purchase_order' | 'debit_note';
export const PURCHASE_PATH: Readonly<Record<PurchaseKind, string>> = {
  purchase_bill: '/purchases/bills',
  purchase_order: '/purchases/orders',
  debit_note: '/purchases/debit-notes',
};
export const PURCHASE_TABS: Readonly<Record<PurchaseKind, readonly string[]>> = {
  purchase_bill: ['all', 'unpaid', 'overdue', 'paid', 'draft', 'void'],
  purchase_order: ['all', 'sent', 'draft', 'billed', 'cancelled'],
  debit_note: ['all', 'issued', 'void'],
};
/** Each list's tab words: bills use `purchases.tab.*`, the others their own. */
export const TAB_NS: Readonly<Record<PurchaseKind, string>> = {
  purchase_bill: 'purchases.tab',
  purchase_order: 'purchases.order.tab',
  debit_note: 'purchases.debitNote.tab',
};

export interface PurchaseRow {
  readonly id: string;
  readonly number: string | null;
  readonly status: string;
  readonly party: { readonly id: string; readonly name: string } | null;
  readonly supplierInvoiceNumber: string | null;
  readonly documentDate: string;
  readonly dueOn: string | null;
  readonly grandTotal: string;
  readonly amountPaid: string;
  readonly amountDue: string;
  readonly isOverdue: boolean;
}
export interface PurchasePage {
  readonly rows: PurchaseRow[];
  readonly total: number;
  readonly count: number;
  readonly grandTotal: string;
  readonly amountDue: string;
  readonly counts: Readonly<Record<string, number>>;
  readonly hasAny: boolean | null;
}
export interface PurchaseLine {
  readonly id: string;
  /** The bill's own line number, which a debit note names (`bill_line_no`). */
  readonly lineNo: number;
  readonly description: string;
  readonly qty: string;
  readonly unitCode: string;
  /** A purchase line's rate is `unit_cost` — `unit_price` is a sale's, and reading it printed "10 BAG × —". */
  readonly unitCost: string;
  readonly taxLabel: string;
  readonly lineTotal: string;
}
export interface PurchaseBill extends PurchaseRow {
  readonly version: number;
  readonly lines: PurchaseLine[];
  readonly subtotal: string;
  readonly tax: string;
  readonly voidReason: string | null;
  /** What standing debit notes already sent back, by line number (dev's `links.returned`). */
  readonly returned: Readonly<Record<string, string>>;
  /** A debit note's own facts (dev's `links`): the bill it answers, why, and what it took off that bill. */
  readonly note: { readonly against: string | null; readonly reason: string | null; readonly applied: string; readonly restock: boolean } | null;
}

const toRow = (w: Wire): PurchaseRow => {
  const p = w.party as Wire | null;
  return {
    id: s(w.id),
    number: sn(w.number),
    status: s(w.status),
    party: p ? { id: s(p.id), name: s(p.name) } : null,
    supplierInvoiceNumber: sn(w.supplier_invoice_number),
    documentDate: s(w.document_date),
    dueOn: sn(w.due_on),
    grandTotal: s(w.grand_total) || '0.00',
    amountPaid: s(w.amount_paid) || '0.00',
    amountDue: s(w.amount_due) || '0.00',
    isOverdue: Boolean(w.is_overdue),
  };
};

/** The list's query string — also what Export sends (IMP-02). */
export const purchaseListParams = (q: { tab: string; dateFrom: string; dateTo: string; q: string; page: number }) => ({ tab: q.tab !== 'all' ? q.tab : undefined, date_from: q.dateFrom || undefined, date_to: q.dateTo || undefined, q: q.q.trim() || undefined, page: q.page > 1 ? q.page : undefined });

export const listPurchases = async (
  kind: PurchaseKind,
  q: { tab: string; dateFrom: string; dateTo: string; q: string; page: number },
  signal?: AbortSignal
): Promise<PurchasePage> => {
  const { data } = await api.get(PURCHASE_PATH[kind], {
    signal,
    params: purchaseListParams(q),
  });
  const meta = (data.meta ?? {}) as Wire;
  const totals = (meta.totals ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toRow),
    total: Number(meta.total ?? 0),
    count: Number(totals.count ?? 0),
    grandTotal: s(totals.grand_total) || '0.00',
    amountDue: s(totals.amount_due) || '0.00',
    counts: (meta.counts ?? {}) as Record<string, number>,
    hasAny: typeof meta.has_any === 'boolean' ? meta.has_any : null,
  };
};

const sum = (...v: unknown[]) => v.reduce<number>((a, x) => a + (Number(s(x)) || 0), 0).toFixed(2);

export const getPurchase = async (kind: PurchaseKind, id: string, signal?: AbortSignal): Promise<PurchaseBill> => {
  const { data } = await api.get(`${PURCHASE_PATH[kind]}/${encodeURIComponent(id)}`, { signal });
  const w = data.data as Wire;
  return {
    ...toRow(w),
    version: Number(w.version) || 0,
    subtotal: s(w.subtotal) || '0.00',
    tax: sum(w.cgst_total, w.sgst_total, w.igst_total, w.cess_total),
    voidReason: sn(w.void_reason),
    returned: (((w.links ?? {}) as Wire).returned ?? {}) as Record<string, string>,
    note:
      kind === 'debit_note'
        ? (() => {
            const k = (w.links ?? {}) as Wire;
            return { against: sn(((k.against ?? {}) as Wire).number), reason: sn(k.reason), applied: s(k.applied) || '0.00', restock: Boolean(k.restock) };
          })()
        : null,
    lines: ((w.lines ?? []) as Wire[]).map((l) => ({
      id: s(l.id),
      lineNo: Number(l.line_no),
      description: s(l.description),
      qty: s(l.qty),
      unitCode: s(l.unit_code),
      unitCost: s(l.unit_cost),
      // Dev's taxRateLabel: a rate reads "GST 5%", never the code "GST5".
      taxLabel: l.tax_rate != null && l.tax_rate !== '' ? `GST ${Number(l.tax_rate)}%` : s(l.tax_code),
      lineTotal: s(l.line_total),
    })),
  };
};

/** Pay the supplier against this bill: a payment out, allocated to it (dev's "Pay" on the bill). */
export const paySupplier = async (input: { bill: PurchaseBill; amount: string; mode: string; reference: string; date: string; key: string }): Promise<void> => {
  await api.post(
    '/payments',
    {
      direction: 'out',
      party_id: input.bill.party?.id,
      payment_date: input.date,
      amount: input.amount,
      mode_breakup: [{ mode: input.mode, amount: input.amount, ...(input.reference.trim() ? { reference: input.reference.trim() } : {}) }],
      allocations: [{ document_type: 'purchase_document', document_id: input.bill.id, amount: input.amount }],
    },
    { headers: { 'Idempotency-Key': input.key } }
  );
};

export const voidPurchase = async (kind: PurchaseKind, id: string, reason: string): Promise<void> => {
  await api.post(`${PURCHASE_PATH[kind]}/${encodeURIComponent(id)}/${kind === 'purchase_order' ? 'cancel' : 'void'}`, { reason });
};

/** Dev's PUR-07 reasons for sending goods back, in its order. */
export const DEBIT_NOTE_REASONS = ['goods_returned', 'damaged_goods', 'short_supply', 'rate_correction', 'qty_correction', 'discount_agreed', 'other'] as const;
export type DebitNoteReason = (typeof DEBIT_NOTE_REASONS)[number];

/** What a line may still send back: bought less what standing debit notes returned, never below 0. */
export const returnableQty = (line: Pick<PurchaseLine, 'lineNo' | 'qty'>, returned: Readonly<Record<string, string>>): string => {
  const left = Math.max(0, Math.round((Number(line.qty) - Number(returned[String(line.lineNo)] ?? 0)) * 1000) / 1000);
  return String(left);
};

/** Dev's `issueDebitNote`: written and issued in one call; the server prices it at the bill's cost. */
export const issueDebitNote = async (
  body: { against_id: string; document_date: string; reason: DebitNoteReason; reason_note: string; restock: boolean; lines: readonly { bill_line_no: number; qty: string }[] },
  key: string
): Promise<{ id: string; number: string | null; grandTotal: string }> => {
  const { data } = await api.post(PURCHASE_PATH.debit_note, body, { headers: { 'Idempotency-Key': key } });
  const w = (data.data?.bill ?? data.data) as Wire;
  return { id: s(w.id), number: sn(w.number), grandTotal: s(w.grand_total) || '0.00' };
};

/** An item as a purchase line needs it: its last cost (`purchase_price`) and how it is tracked (D P3/P4). */
export interface BuyItem {
  readonly id: string;
  readonly name: string;
  readonly unitCode: string;
  readonly cost: string;
  readonly tracking: 'none' | 'batch' | 'serial';
}
export const searchBuyItems = async (q: string, signal?: AbortSignal): Promise<BuyItem[]> => {
  const { data } = await api.get('/items', { signal, params: { q: q || undefined, status: 'active', page_size: 20 } });
  return ((data.data ?? []) as Wire[]).map((w) => {
    const t = s(w.tracking);
    return {
      id: s(w.id),
      name: s(w.name),
      unitCode: s(((w.unit ?? {}) as Wire).code),
      cost: s(w.purchase_price) || '',
      tracking: t === 'batch' || t === 'serial' ? t : 'none',
    };
  });
};

/** One line being written: the item, how many, at what cost, and its batch or IMEI numbers when it keeps them. */
export interface BuyLine {
  readonly item: BuyItem;
  readonly qty: string;
  readonly cost: string;
  readonly batchNo: string;
  readonly expiry: string;
  readonly serials: readonly string[];
}
/** Dev's `toPurchaseWireBody`, for what the phone writes. */
export const buyBody = (input: { partyId: string; supplierInvoice: string; date: string; lines: readonly BuyLine[] }) => ({
  party_id: input.partyId,
  supplier_invoice_number: input.supplierInvoice.trim() || null,
  document_date: input.date,
  lines: input.lines.map((l) => ({
    item_id: l.item.id,
    qty: l.qty,
    unit_cost: l.cost.trim() || null,
    ...(l.item.tracking === 'serial' && l.serials.length ? { serials: l.serials } : {}),
    ...(l.item.tracking === 'batch' && (l.batchNo.trim() || l.expiry) ? { batches: [{ batch_no: l.batchNo.trim(), expiry: l.expiry || null }] } : {}),
  })),
});

/**
 * A new purchase order: saved as a draft, sent later from its own screen
 * (dev's `createPurchaseBill` with kind `purchase_order`).
 */
export const createPurchaseOrder = async (body: ReturnType<typeof buyBody>): Promise<{ id: string }> => {
  const { data } = await api.post(PURCHASE_PATH.purchase_order, body);
  return { id: s((data.data as Wire).id) };
};

/**
 * A new purchase bill, recorded: the draft (the SERVER prices it), then
 * `record` with the payment for the server's own total when paid now. The
 * draft is passed back in on a retry so a lost answer never makes a second
 * one, and the record key is minted once per bill (BR-13).
 */
export const createPurchaseDraft = async (body: ReturnType<typeof buyBody>): Promise<{ id: string; version: number | null; total: string }> => {
  const { data } = await api.post(PURCHASE_PATH.purchase_bill, body);
  const w = data.data as Wire;
  return { id: s(w.id), version: typeof w.version === 'number' ? w.version : null, total: s(w.grand_total) || '0.00' };
};
export const recordPurchase = async (draft: { id: string; version: number | null; total: string }, input: { paidNow: boolean; date: string }, key: string): Promise<{ number: string | null; total: string }> => {
  const { data } = await api.post(
    `${PURCHASE_PATH.purchase_bill}/${encodeURIComponent(draft.id)}/record`,
    {
      ...(draft.version !== null ? { version: draft.version } : {}),
      ...(input.paidNow && Number(draft.total) > 0 ? { payment: { payment_date: input.date, mode_breakup: [{ mode: 'cash', amount: draft.total }] } } : {}),
    },
    { headers: { 'Idempotency-Key': key } }
  );
  const w = data.data as Wire;
  return { number: sn(w.number), total: s(w.grand_total) || draft.total };
};
