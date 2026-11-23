import { api } from '../../../api/client';
import type { PeoplePage, PeopleQuery, Person } from '../types';

/** The Money Book's API (`/moneybook/…`) — the web's `moneybookService.ts`, same paths and mapping. */
type Wire = Readonly<Record<string, unknown>>;

export const MONEYBOOK_PATHS = {
  PEOPLE: '/moneybook/people',
} as const;

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const strOrNull = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));

export const toPerson = (r: Wire): Person => ({
  id: str(r.id),
  name: str(r.name),
  mobile: str(r.mobile),
  balance: str(r.balance || '0.00'),
  lastEntryDate: strOrNull(r.last_entry_date),
  lastEntryNote: str(r.last_entry_note),
  archived: Boolean(r.archived),
  since: str(r.since),
});

/** Only the parameters that say something: `balance=all` and an empty `q` are left off, as on the web. */
export const peopleParams = (query: PeopleQuery): Record<string, string | number> => {
  const params: Record<string, string | number> = {};
  if (query.q) params.q = query.q;
  if (query.balance && query.balance !== 'all') params.balance = query.balance;
  if (query.sort) params.sort = query.sort;
  if (query.page) params.page = query.page;
  if (query.pageSize) params.page_size = query.pageSize;
  return params;
};

export async function listPeople(query: PeopleQuery, signal?: AbortSignal): Promise<PeoplePage> {
  const { data } = await api.get(MONEYBOOK_PATHS.PEOPLE, { params: peopleParams(query), signal });
  const meta = data.meta as Wire;
  const t = meta.totals as Wire;
  return {
    rows: (data.data as Wire[]).map(toPerson),
    total: Number(meta.total),
    page: Number(meta.page),
    pageSize: Number(meta.page_size),
    totals: {
      toGet: str(t.to_get),
      toGive: str(t.to_give),
      net: str(t.net),
      peopleToGet: Number(t.people_to_get),
      peopleToGive: Number(t.people_to_give),
      people: Number(t.people),
    },
  };
}
