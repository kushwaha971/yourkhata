import { api } from '../../../api/client';
import type { Bill, BillLine, BillPage, BillRow, DraftLine, SellItem, BillOrder, BillVehicle } from '../types';

/**
 * The Business app's bills — the web's `salesService.ts`, the same calls. A
 * bill is written the way the web writes it: a draft first, so the SERVER
 * works out GST and the total, then issued with the payment for exactly that
 * total (a walk-in sale must be paid in full, SAL-07 BR-1, and only the
 * server knows the full amount).
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const money = (v: unknown): string => str(v) || '0.00';
export const newKey = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const SALES_PATHS = {
  LIST: '/sales/invoices',
  ONE: (id: string) => `/sales/invoices/${id}`,
  ISSUE: (id: string) => `/sales/invoices/${id}/issue`,
  SHARE: (id: string) => `/sales/invoices/${id}/share-links`,
  ITEMS: '/items',
  PAYMENTS: '/payments',
} as const;

export const toRow = (w: Wire): BillRow => {
  const party = (w.party ?? null) as Wire | null;
  return {
    id: str(w.id),
    number: str(w.number),
    status: str(w.status),
    partyId: party ? str(party.id) : null,
    partyName: party ? str(party.name) : '',
    walkInName: str(w.walk_in_name),
    documentDate: str(w.document_date),
    dueOn: strOrNull(w.due_on),
    grandTotal: money(w.grand_total),
    amountDue: money(w.amount_due),
    isOverdue: w.is_overdue === true || w.status === 'overdue',
  };
};

/** The list's query string — also what Export sends, so the file is the screen (IMP-02). */
export const billListParams = (query: { dateFrom: string; dateTo: string; q: string; page: number }) => ({
  book: 'shop',
  date_from: query.dateFrom,
  date_to: query.dateTo,
  q: query.q.trim() || undefined,
  page: query.page > 1 ? query.page : undefined,
});

/**
 * The Shop's bills (`book=shop`) for a period and a search, as the website's
 * `invoiceListQuery` asks: no ordering of its own (the server's, newest
 * first), the totals and `has_any` from `meta`.
 */
export const listBills = async (
  query: { dateFrom: string; dateTo: string; q: string; page: number },
  signal?: AbortSignal
): Promise<BillPage> => {
  const { data } = await api.get(SALES_PATHS.LIST, { signal, params: billListParams(query) });
  const meta = (data.meta ?? {}) as Wire;
  const totals = meta.totals as Wire | undefined;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toRow),
    page: Number(meta.page) || query.page,
    totalPages: Number(meta.total_pages) || 1,
    total: Number(meta.total) || 0,
    hasAny: typeof meta.has_any === 'boolean' ? meta.has_any : null,
    totals: totals ? { count: Number(totals.count) || 0, grandTotal: money(totals.grand_total), amountDue: money(totals.amount_due) } : null,
  };
};

const sum = (...values: unknown[]): string => values.reduce<number>((a, v) => a + (Number(str(v)) || 0), 0).toFixed(2);

export const toBill = (w: Wire): Bill => ({
  ...toRow(w),
  subtotal: money(w.subtotal),
  discount: money(w.discount_amount),
  tax: sum(w.cgst_total, w.sgst_total, w.igst_total, w.cess_total),
  roundOff: money(w.round_off),
  amountPaid: money(w.amount_paid),
  hasGstin: !!strOrNull(((w.supplier ?? {}) as Wire).gstin),
  version: typeof w.version === 'number' ? w.version : null,
  lines: ((w.lines ?? []) as Wire[]).map(
    (l): BillLine => ({
      id: str(l.id),
      itemId: str(l.item_id),
      description: str(l.description),
      qty: str(l.qty),
      unitCode: str(l.unit_code),
      unitPrice: money(l.unit_price),
      lineTotal: money(l.line_total),
      returnedQty: str(l.returned_qty) || '0',
    })
  ),
});

export const getBill = async (id: string, signal?: AbortSignal): Promise<Bill> => {
  const { data } = await api.get(SALES_PATHS.ONE(id), { signal });
  return toBill(data.data as Wire);
};

/** The shop's items for the bill's search; the stock figure only when the server sends it. */
export const searchItems = async (q: string, signal?: AbortSignal): Promise<SellItem[]> => {
  const { data } = await api.get(SALES_PATHS.ITEMS, { signal, params: { q: q || undefined, status: 'active', page_size: 20 } });
  return ((data.data ?? []) as Wire[]).map((w) => {
    const unit = (w.unit ?? {}) as Wire;
    return {
      id: str(w.id),
      name: str(w.name),
      unitCode: str(unit.code),
      allowDecimal: unit.allow_decimal === true,
      sellingPrice: money(w.selling_price),
      taxCode: str(w.tax_code),
      onHand: w.track_stock === true ? strOrNull(w.on_hand) : null,
    };
  });
};

/**
 * Save a bill: the draft (the server prices it), then the issue with the
 * payment for the server's own total when it is paid now. The two keys are
 * minted once per bill by the caller and REUSED on a retry, so a lost answer
 * never makes two bills (EC-8).
 */
export const saveBill = async (input: {
  partyId: string | null;
  lines: readonly DraftLine[];
  date: string;
  paidNow: boolean;
  draftKey: string;
  issueKey: string;
  order?: BillOrder | null;
  siteId?: string;
  vehicle?: BillVehicle | null;
}): Promise<Bill> => {
  const { data: drafted } = await api.post(SALES_PATHS.LIST, {
    client_draft_key: input.draftKey,
    party_id: input.partyId,
    document_date: input.date,
    lines: input.lines.map((l) => ({ item_id: l.item.id, qty: String(l.qty) })),
    ...(input.siteId ? { site_id: input.siteId } : {}),
    ...(input.vehicle?.number ? { vehicle_number: input.vehicle.number, vehicle_model: input.vehicle.model, mechanic: input.vehicle.mechanic } : {}),
    ...(input.order ? { [{ phone: 'phone_order_id', custom: 'custom_order_id', repair: 'repair_job_id', cafe: 'cafe_order_id' }[input.order.kind]]: input.order.id } : {}),
  });
  const draft = drafted.data as Wire;
  const total = money(draft.grand_total);
  const { data: issued } = await api.post(
    SALES_PATHS.ISSUE(str(draft.id)),
    {
      version: draft.version,
      ...(input.paidNow ? { payment: { payment_date: input.date, mode_breakup: [{ mode: 'cash', amount: total }] } } : {}),
    },
    { headers: { 'Idempotency-Key': input.issueKey } }
  );
  return toBill(issued.data as Wire);
};

/** Got money against one bill: a cash receipt allocated to it (PAY-01), as the web's receive drawer posts it. */
export const receiveOnBill = async (input: { bill: Bill; amount: string; date: string; key: string }): Promise<void> => {
  await api.post(
    SALES_PATHS.PAYMENTS,
    {
      direction: 'in',
      party_id: input.bill.partyId,
      payment_date: input.date,
      amount: input.amount,
      mode_breakup: [{ mode: 'cash', amount: input.amount }],
      allocations: [{ document_type: 'sales_document', document_id: input.bill.id, amount: input.amount }],
    },
    { headers: { 'Idempotency-Key': input.key } }
  );
};

/** The bill's public link, for WhatsApp — one link per bill, reused (SAL-03 FR-5). */
export const shareLink = async (id: string): Promise<string> => {
  const { data } = await api.post(SALES_PATHS.SHARE(id), { channel: 'whatsapp' });
  return str((data.data as Wire).url);
};

/**
 * A draft changed (dev's `updateInvoice` / `updateEstimate`): PATCH with the
 * version it was read at. A line carried over from the draft keeps its own
 * rate (an estimate's quoted price), sent as `unit_price`.
 */
export const updateDraft = async (
  path: string,
  input: { version: number | null; partyId: string | null; lines: readonly DraftLine[] }
): Promise<{ version: number | null; total: string }> => {
  const { data } = await api.patch(path, {
    ...(input.version !== null ? { version: input.version } : {}),
    party_id: input.partyId,
    lines: input.lines.map((l) => ({ item_id: l.item.id, qty: String(l.qty), unit_price: l.item.sellingPrice })),
  });
  const w = data.data as Wire;
  return { version: typeof w.version === 'number' ? w.version : null, total: money(w.grand_total) };
};

/** A draft bill issued: paid now for the server's own total, or on the party's khata. */
export const issueDraftBill = async (id: string, input: { version: number | null; total: string; paidNow: boolean; date: string; key: string }): Promise<Bill> => {
  const { data } = await api.post(
    SALES_PATHS.ISSUE(id),
    {
      ...(input.version !== null ? { version: input.version } : {}),
      ...(input.paidNow ? { payment: { payment_date: input.date, mode_breakup: [{ mode: 'cash', amount: input.total }] } } : {}),
    },
    { headers: { 'Idempotency-Key': input.key } }
  );
  return toBill(data.data as Wire);
};
