import { api } from '../../../api/client';

/**
 * Dev's `paymentService.ts` for the phone: the Business's register
 * (`bucket=shop`, as dev's usePaymentList), one payment with what it paid,
 * and cancelling it with a reason.
 */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));
const sn = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export type PaymentTab = 'all' | 'in' | 'out' | 'void';
export const PAYMENT_TABS: readonly PaymentTab[] = ['all', 'in', 'out', 'void'];
export const PAYMENT_MODES = ['cash', 'upi', 'card', 'bank', 'cheque'] as const;

export interface PaymentRow {
  readonly id: string;
  readonly number: string;
  readonly direction: 'in' | 'out';
  readonly party: { readonly id: string; readonly name: string } | null;
  readonly paymentDate: string;
  readonly amount: string;
  readonly primaryMode: string;
  readonly modesCount: number;
  readonly status: string;
}
export interface PaymentPage {
  readonly rows: PaymentRow[];
  readonly total: number;
  readonly countIn: number;
  readonly countOut: number;
  readonly amountIn: string;
  readonly amountOut: string;
  readonly hasAny: boolean | null;
}
export interface Payment extends PaymentRow {
  readonly note: string;
  readonly reference: string;
  readonly unallocated: string;
  readonly modes: { readonly mode: string; readonly amount: string; readonly reference: string }[];
  readonly allocations: { readonly documentId: string; readonly number: string | null; readonly amount: string; readonly label: string | null }[];
  readonly voidReason: string | null;
  readonly voidedAt: string | null;
}

const toRow = (w: Wire): PaymentRow => {
  const p = w.party as Wire | null;
  return {
    id: s(w.id),
    number: s(w.number),
    direction: w.direction === 'out' ? 'out' : 'in',
    party: p ? { id: s(p.id), name: s(p.name) } : null,
    paymentDate: s(w.payment_date),
    amount: s(w.amount) || '0.00',
    primaryMode: s(w.primary_mode),
    modesCount: Number(w.modes_count) || 1,
    status: s(w.status),
  };
};

/** The list's query string — also what Export sends (IMP-02). */
export const paymentListParams = (f: { tab: PaymentTab; mode: string | null; q: string; dateFrom: string; dateTo: string; page: number }) => ({
  bucket: 'shop',
  date_from: f.dateFrom || undefined,
  date_to: f.dateTo || undefined,
  direction: f.tab === 'in' || f.tab === 'out' ? f.tab : undefined,
  status: f.tab === 'void' ? 'void' : undefined,
  mode: f.mode || undefined,
  q: f.q.trim() || undefined,
  page: f.page > 1 ? f.page : undefined,
});

export const listPayments = async (f: { tab: PaymentTab; mode: string | null; q: string; dateFrom: string; dateTo: string; page: number }, signal?: AbortSignal): Promise<PaymentPage> => {
  const { data } = await api.get('/payments', {
    signal,
    params: paymentListParams(f),
  });
  const meta = (data.meta ?? {}) as Wire;
  const t = (meta.totals ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toRow),
    total: Number(meta.total ?? 0),
    countIn: Number(t.count_in ?? 0),
    countOut: Number(t.count_out ?? 0),
    amountIn: s(t.amount_in) || '0.00',
    amountOut: s(t.amount_out) || '0.00',
    hasAny: typeof meta.has_any === 'boolean' ? meta.has_any : null,
  };
};

export const getPayment = async (id: string, signal?: AbortSignal): Promise<Payment> => {
  const { data } = await api.get(`/payments/${encodeURIComponent(id)}`, { signal });
  const w = data.data as Wire;
  return {
    ...toRow(w),
    note: s(w.note),
    reference: s(w.reference),
    unallocated: s(w.unallocated_amount) || '0.00',
    modes: ((w.mode_breakup ?? []) as Wire[]).map((m) => ({ mode: s(m.mode), amount: s(m.amount), reference: s(m.reference) })),
    allocations: ((w.allocations ?? []) as Wire[]).map((a) => ({ documentId: s(a.document_id), number: sn(a.number), amount: s(a.amount), label: sn(a.label) })),
    voidReason: sn(w.void_reason),
    voidedAt: sn(w.voided_at),
  };
};

export const voidPayment = async (id: string, reason: string, key: string): Promise<void> => {
  await api.post(`/payments/${encodeURIComponent(id)}/void`, { reason }, { headers: { 'Idempotency-Key': key } });
};
