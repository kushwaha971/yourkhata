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
