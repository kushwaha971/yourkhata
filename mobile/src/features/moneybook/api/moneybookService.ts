import { api } from '../../../api/client';
import type { Entry, EntriesPage, EntryKind, NewEntry, PeoplePage, PeopleQuery, Person, ReminderLog, ReportPage } from '../types';

/** The Money Book's API (`/moneybook/…`) — the web's `moneybookService.ts`, same paths and mapping. */
type Wire = Readonly<Record<string, unknown>>;

export const MONEYBOOK_PATHS = {
  PEOPLE: '/moneybook/people',
  PERSON: (id: string) => `/moneybook/people/${id}`,
  ENTRIES: (id: string) => `/moneybook/people/${id}/entries`,
  REPORT: '/moneybook/report',
  OLD_DUES: '/moneybook/old-dues',
  REMINDERS: '/moneybook/reminders',
  REMINDER_TEXT: '/moneybook/reminders/text',
  REMOVE: (id: string) => `/moneybook/entries/${id}/remove`,
  REPLACE: (id: string) => `/moneybook/entries/${id}/replace`,
} as const;

/** Every write carries an idempotency key, so a retry after a dropped answer cannot save twice. */
const key = (): string => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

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
  promiseOn: strOrNull(r.promise_on),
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

export const toEntry = (r: Wire): Entry => ({
  id: str(r.id),
  personId: str(r.person_id),
  kind: r.kind === 'got' ? 'got' : 'gave',
  amount: str(r.amount),
  note: str(r.note),
  entryDate: str(r.entry_date),
  createdAt: str(r.created_at),
  balanceAfter: strOrNull(r.balance_after),
  personName: str(r.person_name),
  status: r.status === 'removed' ? 'removed' : 'live',
  reason: str(r.reason),
});

export async function getPerson(id: string, signal?: AbortSignal): Promise<Person> {
  const { data } = await api.get(MONEYBOOK_PATHS.PERSON(id), { signal });
  return toPerson(data.data as Wire);
}

export async function listEntries(id: string, page: number, signal?: AbortSignal, includeRemoved = false): Promise<EntriesPage> {
  const params = { page, page_size: 50, ...(includeRemoved ? { include_removed: 'true' } : {}) };
  const { data } = await api.get(MONEYBOOK_PATHS.ENTRIES(id), { params, signal });
  const meta = data.meta as Wire;
  return { rows: (data.data as Wire[]).map(toEntry), total: Number(meta.total), page: Number(meta.page) };
}

export async function addPerson(input: { name: string; mobile: string }): Promise<Person> {
  const { data } = await api.post(MONEYBOOK_PATHS.PEOPLE, input, { headers: { 'Idempotency-Key': key() } });
  return toPerson(data.data as Wire);
}

/** Saves the entry and returns it with the person as they are after it. */
export async function addEntry(input: NewEntry): Promise<{ entry: Entry; person: Person }> {
  const body = { kind: input.kind, amount: input.amount, note: input.note, entry_date: input.entryDate };
  const { data } = await api.post(MONEYBOOK_PATHS.ENTRIES(input.personId), body, { headers: { 'Idempotency-Key': key() } });
  return { entry: toEntry(data.data as Wire), person: toPerson((data.meta as Wire).person as Wire) };
}

/** Takes an entry back (the website's Remove): the server keeps it, marked removed, and returns the person after. */
export async function removeEntry(input: { entryId: string; reason: string; key: string }): Promise<Person> {
  const { data } = await api.post(MONEYBOOK_PATHS.REMOVE(input.entryId), { reason: input.reason }, { headers: { 'Idempotency-Key': input.key } });
  return toPerson((data.meta as Wire).person as Wire);
}

/** Changes an entry (the website's Change): the old one is kept, marked removed, and a new one takes its place. */
export async function replaceEntry(input: { entryId: string; kind: EntryKind; amount: string; note: string; entryDate: string; key: string }): Promise<Person> {
  const body = { kind: input.kind, amount: input.amount, note: input.note, entry_date: input.entryDate, reason: '' };
  const { data } = await api.post(MONEYBOOK_PATHS.REPLACE(input.entryId), body, { headers: { 'Idempotency-Key': input.key } });
  return toPerson((data.meta as Wire).person as Wire);
}

export const newEntryKey = key;

/** "After this: ₹8,000 to get" — the server's own rule, nothing saved (the website's `previewEntry`). */
export async function previewEntry(personId: string, input: { kind: EntryKind; amount: string }, signal?: AbortSignal): Promise<string> {
  const { data } = await api.post(`${MONEYBOOK_PATHS.ENTRIES(personId)}?preview=true`, { kind: input.kind, amount: input.amount, note: '', entry_date: '' }, { signal });
  return str((data.data as Wire).balance_after);
}

/** Edit person (the website's `PersonFormDrawer` in edit mode): name and mobile, nothing else. */
export async function updatePerson(input: { id: string; name: string; mobile: string }): Promise<Person> {
  const { data } = await api.patch(MONEYBOOK_PATHS.PERSON(input.id), { name: input.name, mobile: input.mobile });
  return toPerson(data.data as Wire);
}

/** The day a person promised to pay (owner, 11 Dec), or null to clear it: what Reminders buckets by. */
export async function setPromise(id: string, day: string | null): Promise<Person> {
  const { data } = await api.patch(MONEYBOOK_PATHS.PERSON(id), { promise_on: day });
  return toPerson(data.data as Wire);
}

export async function getReport(range: { from: string; to: string; person?: string }, signal?: AbortSignal): Promise<ReportPage> {
  const { data } = await api.get(MONEYBOOK_PATHS.REPORT, { params: { from: range.from, to: range.to, page_size: 100, ...(range.person ? { person: range.person } : {}) }, signal });
  const meta = data.meta as Wire;
  const s = meta.summary as Wire;
  return {
    rows: (data.data as Wire[]).map(toEntry),
    total: Number(meta.total),
    summary: {
      youGave: str(s.you_gave),
      youGot: str(s.you_got),
      toGetNow: str(s.to_get_now),
      toGiveNow: str(s.to_give_now),
      peopleToGet: Number(s.people_to_get),
      peopleToGive: Number(s.people_to_give),
    },
  };
}

/** No `days` asks for the owner's own setting (`meta.days`), as the website does. */
export async function listOldDues(days: number | undefined, signal?: AbortSignal): Promise<{ rows: Person[]; total: number; days: number }> {
  const { data } = await api.get(MONEYBOOK_PATHS.OLD_DUES, { params: { ...(days ? { days } : {}), page_size: 100 }, signal });
  const meta = data.meta as Wire;
  return { rows: (data.data as Wire[]).map(toPerson), total: Number(meta.total), days: Number(meta.days) || days || 30 };
}

export async function listReminders(signal?: AbortSignal): Promise<ReminderLog[]> {
  const { data } = await api.get(MONEYBOOK_PATHS.REMINDERS, { params: { page_size: 100 }, signal });
  return (data.data as Wire[]).map((r) => ({ id: str(r.id), personId: str(r.person_id), openedAt: str(r.opened_at), channel: str(r.channel) === 'sms' ? 'sms' : 'whatsapp', text: str(r.text) }));
}

/** The server writes the reminder, in the owner's language, from the person's own balance. */
export async function reminderText(personId: string, lang: string): Promise<string> {
  const { data } = await api.get(MONEYBOOK_PATHS.REMINDER_TEXT, { params: { person: personId, lang } });
  return str((data.data as Wire).text);
}

/** Records that WhatsApp was opened with this text, so the Reminders tab can say who was reminded when. */
export async function logReminder(input: { personId: string; text: string }): Promise<void> {
  await api.post(
    MONEYBOOK_PATHS.REMINDERS,
    { person_id: input.personId, tone: 'polite', channel: 'whatsapp', text: input.text },
    { headers: { 'Idempotency-Key': key() } }
  );
}
