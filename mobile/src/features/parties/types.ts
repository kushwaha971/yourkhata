/**
 * A shop's parties, as the server sends them (`GET /parties`, `GET
 * /parties/{id}`, `GET /parties/{id}/ledger-entries`), mapped the way the
 * web's `partyService.ts` maps them. `balance` is signed: + they owe the
 * shop (to collect), − the shop owes them (to pay, or their advance).
 */
export type PartyType = 'customer' | 'supplier';
/** The web's `balance=` values; '' is "All". On a Suppliers list `i_owe` is "To pay". */
export type PartyBalanceFilter = '' | 'owes_me' | 'i_owe' | 'settled';
/** The web's `late=`: '' any, `overdue` the Late chip, the rest the filter sheet's "Due". */
export type PartyLateFilter = '' | 'overdue' | 'not_due' | '1_30' | 'over_30';
export type PartyStatus = 'active' | 'archived';

export interface PartyRow {
  readonly id: string;
  readonly name: string;
  readonly mobile: string;
  /** The Shop's figure for this list's side (`?book=shop`): + to collect, − to pay or advance. */
  readonly balance: string;
  readonly lastActivityAt: string | null;
  readonly collectionDate: string | null;
  readonly isCustomer: boolean;
  readonly isSupplier: boolean;
  readonly status: PartyStatus;
  /** The server's Shop facts (`shop`); null when it sent none. */
  readonly shop: {
    readonly customerBalance: string;
    readonly supplierBalance: string;
    readonly daysOverdue: number | null;
    readonly lastActivityAt: string | null;
    readonly lastActivityKind: string | null;
  } | null;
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
  readonly counts: ShopCounts | null;
}

/** The web's `PartyListParams` for the Shop's lists, the type fixed by the page. */
export interface PartyQuery {
  readonly q: string;
  readonly balance: PartyBalanceFilter;
  readonly late: PartyLateFilter;
  /** Tag NAMES, comma-separated, as the web's `?tag=` carries them. */
  readonly tag: string;
  readonly status: PartyStatus;
  readonly ordering: string;
}

/** `meta.shop_counts`: the chips' numbers, over the search without balance or late. */
export interface ShopCounts {
  readonly all: number;
  readonly owes: number;
  readonly advance: number;
  readonly late: number;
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
