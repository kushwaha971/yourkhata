/**
 * The Money Book's list types — `frontend/.../moneybook/types/moneybook.types.ts`,
 * the subset the People screen reads. The wire is mapped to these in
 * `api/moneybookService.ts`, exactly as on the web.
 */
export type BalanceFilter = 'all' | 'get' | 'give' | 'settled';
export type PeopleSort = 'last_entry' | 'name' | 'amount';

export interface Person {
  readonly id: string;
  readonly name: string;
  readonly mobile: string;
  /** Signed decimal string: + they owe you (to get), − you owe them (to give). */
  readonly balance: string;
  readonly lastEntryDate: string | null;
  readonly lastEntryNote: string;
  readonly archived: boolean;
  readonly since: string;
  /** The day they promised to pay (ISO), or null; meaningful only while they owe. */
  readonly promiseOn: string | null;
}

export interface PeopleTotals {
  readonly toGet: string;
  readonly toGive: string;
  readonly net: string;
  readonly peopleToGet: number;
  readonly peopleToGive: number;
  readonly people: number;
}

export interface PeoplePage {
  readonly rows: Person[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
  readonly totals: PeopleTotals;
}

export interface PeopleQuery {
  readonly q?: string;
  readonly balance?: BalanceFilter;
  readonly sort?: PeopleSort;
  readonly page?: number;
  readonly pageSize?: number;
}

/** One line in a person's book: what was given or got, and the balance after it. */
export type EntryKind = 'gave' | 'got';
export interface Entry {
  readonly id: string;
  readonly personId: string;
  readonly kind: EntryKind;
  readonly amount: string;
  readonly note: string;
  readonly entryDate: string;
  readonly createdAt: string;
  /** Signed, as `Person.balance`; absent on report rows. */
  readonly balanceAfter: string | null;
  readonly personName: string;
  /** `removed` for an entry taken back and for the row that took it back; only shown with Show removed. */
  readonly status: 'live' | 'removed';
  /** Why it was removed or changed, as the owner typed it. */
  readonly reason: string;
}

export interface EntriesPage {
  readonly rows: Entry[];
  readonly total: number;
  readonly page: number;
}

export interface ReportSummary {
  readonly youGave: string;
  readonly youGot: string;
  readonly toGetNow: string;
  readonly toGiveNow: string;
  readonly peopleToGet: number;
  readonly peopleToGive: number;
}

export interface ReportPage {
  readonly rows: Entry[];
  readonly total: number;
  readonly summary: ReportSummary;
}

export interface ReminderLog {
  readonly id: string;
  readonly personId: string;
  readonly openedAt: string;
  /** How it went and what it said, as the website's Reminders log shows it. */
  readonly channel: 'whatsapp' | 'sms';
  readonly text: string;
}

export interface NewEntry {
  readonly personId: string;
  readonly kind: EntryKind;
  readonly amount: string;
  readonly note: string;
  readonly entryDate: string;
}
