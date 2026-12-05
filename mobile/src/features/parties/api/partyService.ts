import { api } from '../../../api/client';
import type { LedgerLine, LedgerPage, PartyDetail, PartyEntryKind, PartyPage, PartyQuery, PartyRow } from '../types';

/**
 * The Business app's parties — the web's `partyService.ts`, the same calls:
 * the list with its whole-filter totals, one party, and its khata lines with
 * the running balance the SERVER computed (never summed here).
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const key = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const PARTY_PATHS = {
  LIST: '/parties',
  ONE: (id: string) => `/parties/${id}`,
  ENTRIES: (id: string) => `/parties/${id}/ledger-entries`,
} as const;

const ORDERING = { recent: '-last_activity_at', name: 'name', amount: '-balance' } as const;

const toRow = (w: Wire): PartyRow => ({
  id: str(w.id),
  name: str(w.name),
  mobile: str(w.mobile),
  balance: str(w.balance) || '0.00',
  lastActivityAt: strOrNull(w.last_activity_at),
  collectionDate: strOrNull(w.collection_date),
});

export const listParties = async (query: PartyQuery & { page: number; pageSize: number }, signal?: AbortSignal): Promise<PartyPage> => {
  const { data } = await api.get(PARTY_PATHS.LIST, {
    signal,
    params: {
      q: query.q || undefined,
      type: query.type,
      balance: query.balance === 'all' ? undefined : query.balance,
      ordering: ORDERING[query.sort],
      page: query.page,
      page_size: query.pageSize,
    },
  });
  const meta = (data.meta ?? {}) as Wire;
  const totals = meta.totals as Wire | undefined;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toRow),
    total: Number(meta.total) || 0,
    page: Number(meta.page) || query.page,
    totalPages: Number(meta.total_pages) || 1,
    totals: totals ? { receivable: str(totals.receivable) || '0.00', payable: str(totals.payable) || '0.00', count: Number(totals.count) || 0 } : null,
  };
};

export const getParty = async (id: string, signal?: AbortSignal): Promise<PartyDetail> => {
  const { data } = await api.get(PARTY_PATHS.ONE(id), { signal });
  const w = data.data as Wire;
  return {
    id: str(w.id),
    name: str(w.name),
    mobile: str(w.mobile),
    gstin: str(w.gstin),
    balance: str(w.balance) || '0.00',
    creditLimit: strOrNull(w.credit_limit),
    isCustomer: w.is_customer !== false,
    isSupplier: w.is_supplier === true,
  };
};

const toLine = (w: Wire): LedgerLine => ({
  id: str(w.id),
  direction: w.direction === 'credit' ? 'credit' : 'debit',
  amount: str(w.amount) || '0.00',
  entryDate: str(w.entry_date),
  entryType: str(w.entry_type),
  note: str(w.note),
  paymentMode: strOrNull(w.payment_mode),
  runningBalance: str(w.running_balance) || '0.00',
  status: str(w.status),
});

export const listLines = async (id: string, cursor: string | null, signal?: AbortSignal): Promise<LedgerPage> => {
  const { data } = await api.get(PARTY_PATHS.ENTRIES(id), { signal, params: { cursor: cursor ?? undefined } });
  const meta = (data.meta ?? {}) as Wire;
  return { lines: ((data.data ?? []) as Wire[]).map(toLine), nextCursor: meta.has_more ? strOrNull(meta.next_cursor) : null };
};

/** You gave (debit) or Got money (credit, cash) — LED-01, the web's khata drawer. */
export const postLine = async (input: { partyId: string; kind: PartyEntryKind; amount: string; note: string; entryDate: string }): Promise<LedgerLine> => {
  const { data } = await api.post(
    PARTY_PATHS.ENTRIES(input.partyId),
    {
      party_id: input.partyId,
      direction: input.kind === 'gave' ? 'debit' : 'credit',
      amount: input.amount,
      entry_date: input.entryDate,
      note: input.note || undefined,
      ...(input.kind === 'got' ? { payment_mode: 'cash' } : {}),
    },
    { headers: { 'Idempotency-Key': key() } }
  );
  return toLine(data.data as Wire);
};
