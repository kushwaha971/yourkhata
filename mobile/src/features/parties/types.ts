/**
 * A shop's parties, as the server sends them (`GET /parties`, `GET
 * /parties/{id}`, `GET /parties/{id}/ledger-entries`), mapped the way the
 * web's `partyService.ts` maps them. `balance` is signed: + they owe the
 * shop (to collect), − the shop owes them (to pay, or their advance).
 */
export type PartyType = 'customer' | 'supplier';
export type PartyBalanceFilter = 'all' | 'owes_me' | 'i_owe' | 'settled';
export type PartySort = 'recent' | 'name' | 'amount';

export interface PartyRow {
  readonly id: string;
  readonly name: string;
  readonly mobile: string;
  readonly balance: string;
  readonly lastActivityAt: string | null;
  readonly collectionDate: string | null;
}

export interface PartyTotals {
  readonly receivable: string;
  readonly payable: string;
  readonly count: number;
}

export interface PartyPage {
  readonly rows: PartyRow[];
  readonly total: number;
  readonly page: number;
  readonly totalPages: number;
  readonly totals: PartyTotals | null;
}

export interface PartyQuery {
  readonly q: string;
  readonly type: PartyType;
  readonly balance: PartyBalanceFilter;
  readonly sort: PartySort;
}

export interface PartyDetail {
  readonly id: string;
  readonly name: string;
  readonly mobile: string;
  readonly gstin: string;
  readonly balance: string;
  readonly creditLimit: string | null;
  readonly isCustomer: boolean;
  readonly isSupplier: boolean;
}

export interface LedgerLine {
  readonly id: string;
  readonly direction: 'debit' | 'credit';
  readonly amount: string;
  readonly entryDate: string;
  readonly entryType: string;
  readonly note: string;
  readonly paymentMode: string | null;
  readonly runningBalance: string;
  readonly status: string;
  /** What wrote the line on the Shop's book — a bill or a receipt — and its number. */
  readonly sourceType: string | null;
  readonly sourceId: string | null;
  readonly sourceNumber: string | null;
}

export interface LedgerPage {
  readonly lines: LedgerLine[];
  readonly nextCursor: string | null;
}

/**
 * The Shop's khata takes one kind of entry from the phone: money received,
 * as a receipt (DEC-019). "You gave" belongs to the Money Book's khata and
 * is not offered here, as the web's Shop khata does not offer it.
 */
export type PartyEntryKind = 'got';
