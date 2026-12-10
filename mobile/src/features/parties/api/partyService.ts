import { api } from '../../../api/client';
import type {
  LedgerLine,
  LedgerPage,
  PartyDetail,
  PartyPage,
  PartyQuery,
  PartyRow,
  PartyType,
} from '../types';

/**
 * The Business app's parties — the web's `partyService.ts`, the same calls:
 * the list with its whole-filter totals, one party, and its khata lines with
 * the running balance the SERVER computed (never summed here).
 *
 * Every call reads the SHOP's book (`?book=shop`, DEC-019): a party's bills
 * and the receipts against them. Without it the khata read the Money Book's
 * book instead, and a ₹3,950 credit bill left the party at ₹0 (Sales e2e,
 * 5 Dec). Each app shows only its own money, as the web does.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null =>
  typeof v === 'string' && v ? v : null;

export const PARTY_PATHS = {
  LIST: '/parties',
  ONE: (id: string) => `/parties/${id}`,
  ENTRIES: (id: string) => `/parties/${id}/ledger-entries`,
  PAYMENTS: '/payments',
  TAGS: '/parties/tags',
  REMINDERS: '/reminders',
  REMINDER_PREVIEW: '/reminders/preview',
  REMINDER_SEND: (id: string) => `/reminders/${id}/send`,
} as const;
const BOOK = 'shop';

const toRow = (w: Wire): PartyRow => {
  const shop = w.shop as Wire | undefined;
  return {
    id: str(w.id),
    name: str(w.name),
    mobile: str(w.mobile),
    balance: str(w.balance) || '0.00',
    lastActivityAt:
      strOrNull(shop?.last_activity_at) ?? strOrNull(w.last_activity_at),
    collectionDate: strOrNull(w.collection_date),
    isCustomer: w.is_customer !== false,
    isSupplier: w.is_supplier === true,
    status: w.status === 'archived' ? 'archived' : 'active',
    shop: shop
      ? {
          customerBalance: str(shop.customer_balance) || '0.00',
          supplierBalance: str(shop.supplier_balance) || '0.00',
          daysOverdue:
            typeof shop.days_overdue === 'number' ? shop.days_overdue : null,
          lastActivityAt: strOrNull(shop.last_activity_at),
          lastActivityKind: strOrNull(shop.last_activity_kind),
        }
      : null,
  };
};

/** The web's `partyFilterQuery` for a Shop list: blanks travel as absent. */
export const listParams = (type: PartyType | null, q: PartyQuery) => ({
  book: BOOK,
  type: type ?? undefined,
  q: q.q || undefined,
  status: q.status,
  balance: q.balance || undefined,
  late: q.late || undefined,
  tag: q.tag || undefined,
  ordering: q.ordering,
});

export const listParties = async (
  type: PartyType | null,
  query: PartyQuery & { page: number; pageSize: number },
  signal?: AbortSignal,
): Promise<PartyPage> => {
  const { data } = await api.get(PARTY_PATHS.LIST, {
    signal,
    params: {
      ...listParams(type, query),
      page: query.page,
      page_size: query.pageSize,
    },
  });
  const meta = (data.meta ?? {}) as Wire;
  const totals = meta.totals as Wire | undefined;
  const counts = meta.shop_counts as Wire | undefined;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toRow),
    total: Number(meta.total) || 0,
    page: Number(meta.page) || query.page,
    totalPages: Number(meta.total_pages) || 1,
    totals: totals
      ? {
          receivable: str(totals.receivable) || '0.00',
          payable: str(totals.payable) || '0.00',
          count: Number(totals.count) || 0,
        }
      : null,
    counts: counts
      ? {
          all: Number(counts.all) || 0,
          owes: Number(counts.owes) || 0,
          advance: Number(counts.advance) || 0,
          late: Number(counts.late) || 0,
        }
      : null,
  };
};

/** A picker's search (bill, purchase, expense…): active people by name, or most recent first with no words. `null` is anyone. */
export const searchParties = (
  type: PartyType | null,
  q: string,
  signal?: AbortSignal,
): Promise<PartyPage> =>
  listParties(
    type,
    {
      q: q.trim(),
      balance: '',
      late: '',
      tag: '',
      status: 'active',
      ordering: q.trim() ? 'name' : '-last_activity_at',
      page: 1,
      pageSize: 20,
    },
    signal,
  );

/** How many a filter DRAFT would show — the web's `usePartyFilterCount`: one-row page, its `meta.total`. */
export const countParties = async (
  type: PartyType,
  query: PartyQuery,
  signal?: AbortSignal,
): Promise<number> => {
  const { data } = await api.get(PARTY_PATHS.LIST, {
    signal,
    params: { ...listParams(type, query), page: 1, page_size: 1 },
  });
  return Number((data.meta ?? {}).total) || 0;
};

/** The business's tags, by name, for the filter sheet (`GET /parties/tags`). */
export const listTagNames = async (signal?: AbortSignal): Promise<string[]> => {
  const { data } = await api.get(PARTY_PATHS.TAGS, { signal });
  return ((data.data ?? []) as Wire[]).map(t => str(t.name)).filter(Boolean);
};

/**
 * Remind on WhatsApp, the web's Shop reminder (`PartyReminderSheet book="shop"`):
 * the server writes the text from the Shop balance, the reminder row is made,
 * and the tap is recorded with the words sent. WhatsApp opens on the caller's side.
 */
export const reminderPreview = async (
  partyId: string,
): Promise<{ text: string; hasMobile: boolean }> => {
  const { data } = await api.post(PARTY_PATHS.REMINDER_PREVIEW, {
    party_id: partyId,
    book: BOOK,
  });
  const w = data.data as Wire;
  return { text: str(w.text), hasMobile: w.has_mobile !== false };
};
export const logReminder = async (
  partyId: string,
  text: string,
): Promise<void> => {
  const { data } = await api.post(PARTY_PATHS.REMINDERS, {
    party_id: partyId,
    channel: 'whatsapp_manual',
    book: BOOK,
  });
  await api.post(PARTY_PATHS.REMINDER_SEND(str((data.data as Wire).id)), {
    text,
  });
};

export const getParty = async (
  id: string,
  signal?: AbortSignal,
): Promise<PartyDetail> => {
  const { data } = await api.get(PARTY_PATHS.ONE(id), {
    signal,
    params: { book: BOOK },
  });
  const w = data.data as Wire;
  return {
    id: str(w.id),
    name: str(w.name),
    mobile: str(w.mobile),
    gstin: str(w.gstin),
    // The detail's `balance` stays the Money Book's; the Shop's is beside it.
    balance: str(w.shop_balance) || '0.00',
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
  sourceType: strOrNull(((w.source ?? {}) as Wire).type),
  sourceId: strOrNull(((w.source ?? {}) as Wire).id),
  sourceNumber: strOrNull(((w.source ?? {}) as Wire).number),
});

export const listLines = async (
  id: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<LedgerPage> => {
  const { data } = await api.get(PARTY_PATHS.ENTRIES(id), {
    signal,
    params: { book: BOOK, cursor: cursor ?? undefined },
  });
  const meta = (data.meta ?? {}) as Wire;
  return {
    lines: ((data.data ?? []) as Wire[]).map(toLine),
    nextCursor: meta.has_more ? strOrNull(meta.next_cursor) : null,
  };
};

/**
 * Got money on the Shop's khata: a cash receipt the server applies to the
 * party's oldest open bills (`allocations: "auto"`), in the Shop's bucket —
 * the web's khata payment, not a Money Book line.
 */
export const postReceipt = async (input: {
  partyId: string;
  amount: string;
  note: string;
  entryDate: string;
  key: string;
  direction?: 'in' | 'out';
}): Promise<void> => {
  await api.post(
    PARTY_PATHS.PAYMENTS,
    {
      direction: input.direction ?? 'in',
      party_id: input.partyId,
      payment_date: input.entryDate,
      amount: input.amount,
      mode_breakup: [{ mode: 'cash', amount: input.amount }],
      allocations: 'auto',
      bucket: BOOK,
      note: input.note,
    },
    { headers: { 'Idempotency-Key': input.key } },
  );
};

/** The web's party form values — the fields the phone offers, in the web's order. */
export interface PartyFormValues {
  readonly name: string;
  readonly mobile: string;
  readonly isCustomer: boolean;
  readonly isSupplier: boolean;
  readonly openingAmount: string;
  readonly openingDirection: 'debit' | 'credit';
  /** The web's default is today (UAT D6); the server posts no opening entry without it. */
  readonly openingAsOf: string;
  readonly creditLimit: string;
  readonly creditDays: string;
  readonly gstin: string;
  readonly line1: string;
  readonly city: string;
  readonly pincode: string;
  readonly email: string;
  readonly notes: string;
}

/** The web's `toWireBody`: blanks travel as absent; the opening balance only on create. */
export const toPartyBody = (
  v: PartyFormValues,
  create: boolean,
): Record<string, unknown> => {
  const text = (x: string) => (x.trim() ? x.trim() : undefined);
  const address = {
    ...(text(v.line1) ? { line1: text(v.line1) } : {}),
    ...(text(v.city) ? { city: text(v.city) } : {}),
    ...(text(v.pincode) ? { pincode: text(v.pincode) } : {}),
  };
  return {
    name: v.name.trim(),
    is_customer: v.isCustomer,
    is_supplier: v.isSupplier,
    mobile: text(v.mobile.replace(/\D/g, '')),
    email: text(v.email),
    gstin: text(v.gstin.toUpperCase()),
    notes: v.notes.trim(),
    credit_limit: text(v.creditLimit),
    credit_days: text(v.creditDays) ? Number(v.creditDays) : undefined,
    ...(Object.keys(address).length ? { billing_address: address } : {}),
    ...(create && text(v.openingAmount)
      ? {
          opening_balance_amount: v.openingAmount,
          opening_balance_direction: v.openingDirection,
          ...(text(v.openingAsOf)
            ? { opening_balance_as_of: v.openingAsOf }
            : {}),
        }
      : {}),
  };
};

/** The form's starting values for Edit, read from the server's own copy. */
export const getPartyForm = async (id: string): Promise<PartyFormValues> => {
  const { data } = await api.get(PARTY_PATHS.ONE(id));
  const w = data.data as Wire;
  const a = (w.billing_address ?? {}) as Wire;
  return {
    name: str(w.name),
    mobile: str(w.mobile).replace(/^\+91/, ''),
    isCustomer: w.is_customer !== false,
    isSupplier: w.is_supplier === true,
    openingAmount: '',
    openingDirection: 'debit',
    openingAsOf: '',
    creditLimit: str(w.credit_limit),
    creditDays: w.credit_days == null ? '' : String(w.credit_days),
    gstin: str(w.gstin),
    line1: str(a.line1),
    city: str(a.city),
    pincode: str(a.pincode),
    email: str(w.email),
    notes: str(w.notes),
  };
};

export const saveParty = async (
  id: string | null,
  v: PartyFormValues,
  key: string,
): Promise<{ id: string; name: string }> => {
  const { data } = id
    ? await api.patch(PARTY_PATHS.ONE(id), toPartyBody(v, false))
    : await api.post(PARTY_PATHS.LIST, toPartyBody(v, true), {
        headers: { 'Idempotency-Key': key },
      });
  const w = data.data as Wire;
  return { id: str(w.id), name: str(w.name) };
};
