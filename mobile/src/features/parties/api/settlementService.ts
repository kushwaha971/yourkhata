import { api } from '../../../api/client';

/**
 * BP-08 — settling one person's Shop customer balance against their supplier
 * balance: the website's `shopSettlementService.ts`, the same calls. No cash
 * changes hands; the server writes a receipt and a payment, linked.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const BASE = '/payments/shop-settlements';

export interface SettlementDocument {
  readonly number: string;
  readonly amountDue: string;
}
export interface SettlementFigures {
  readonly name: string;
  readonly isCustomer: boolean;
  readonly isSupplier: boolean;
  readonly archived: boolean;
  readonly customerBalance: string;
  readonly supplierBalance: string;
  /** The most that may be settled now: the smaller balance, never below zero. */
  readonly maxAmount: string;
  /** Oldest first, the order the server settles them in. */
  readonly invoices: readonly SettlementDocument[];
  readonly bills: readonly SettlementDocument[];
}

const docs = (w: unknown): SettlementDocument[] =>
  ((w ?? []) as Wire[]).map(d => ({
    number: str(d.number),
    amountDue: str(d.amount_due) || '0.00',
  }));

export const settlementFigures = async (
  partyId: string,
  signal?: AbortSignal,
): Promise<SettlementFigures> => {
  const { data } = await api.get(BASE, {
    signal,
    params: { party_id: partyId },
  });
  const d = data.data as Wire;
  const party = (d.party ?? {}) as Wire;
  const documents = (d.documents ?? {}) as Wire;
  return {
    name: str(party.name),
    isCustomer: party.is_customer === true,
    isSupplier: party.is_supplier === true,
    archived: party.status === 'archived',
    customerBalance: str(d.customer_balance) || '0.00',
    supplierBalance: str(d.supplier_balance) || '0.00',
    maxAmount: str(d.max_amount) || '0.00',
    invoices: docs(documents.invoices),
    bills: docs(documents.bills),
  };
};

/** The server re-reads both balances under a lock and refuses when `expected` is stale. */
export const settle = async (
  input: {
    partyId: string;
    amount: string;
    expected: { customerBalance: string; supplierBalance: string };
  },
  key: string,
): Promise<{ id: string; amount: string }> => {
  const { data } = await api.post(
    BASE,
    {
      party_id: input.partyId,
      amount: input.amount,
      note: '',
      expected: {
        customer_balance: input.expected.customerBalance,
        supplier_balance: input.expected.supplierBalance,
      },
    },
    { headers: { 'Idempotency-Key': key } },
  );
  const w = data.data as Wire;
  return { id: str(w.id), amount: str(w.amount) };
};

/** The message to send the person, signed with the business's name only. */
export const settlementMessage = async (
  id: string,
  locale: string,
): Promise<{ text: string; mobile: string | null }> => {
  const { data } = await api.post(`${BASE}/${encodeURIComponent(id)}/share`, {
    locale,
  });
  const w = data.data as Wire;
  return { text: str(w.text), mobile: str(w.mobile) || null };
};

// ── The sheet's arithmetic, the website's `settlementFacts.ts`, in whole paise ──

const MONEY = /^\d+(\.\d{1,2})?$/;
const paise = (v: string): number => Math.round(Number(v) * 100);
const money = (p: number): string => (p / 100).toFixed(2);

export type AmountCheck = 'empty' | 'invalid' | 'zero' | 'over' | 'ok';
export const checkAmount = (raw: string, max: string): AmountCheck => {
  const text = raw.trim();
  if (!text) return 'empty';
  if (!MONEY.test(text)) return 'invalid';
  if (paise(text) <= 0) return 'zero';
  return paise(text) > paise(max) ? 'over' : 'ok';
};
export const canSettle = (max: string): boolean => paise(max) > 0;
export const balancesAfter = (
  f: SettlementFigures,
  amount: string,
): { customerBalance: string; supplierBalance: string } => {
  if (checkAmount(amount, f.maxAmount) !== 'ok') return f;
  const a = paise(amount.trim());
  return {
    customerBalance: money(paise(f.customerBalance) - a),
    supplierBalance: money(paise(f.supplierBalance) - a),
  };
};
/** Which bills the amount reaches, oldest first, each up to what it still owes. */
export const settledDocuments = (
  documents: readonly SettlementDocument[],
  amount: string,
  max: string,
): SettlementDocument[] => {
  if (checkAmount(amount, max) !== 'ok') return [];
  let left = paise(amount.trim());
  const picks: SettlementDocument[] = [];
  for (const d of documents) {
    if (left <= 0) break;
    const due = paise(d.amountDue);
    if (due <= 0) continue;
    const take = Math.min(due, left);
    picks.push({ number: d.number, amountDue: money(take) });
    left -= take;
  }
  return picks;
};
