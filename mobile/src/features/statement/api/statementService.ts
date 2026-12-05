import { api } from '../../../api/client';

/**
 * LED-04 — the web's `statementService.ts`: `/parties/{id}/statement` with
 * the same period, corrections switch and cursor; and its presets, resolved
 * against the tenant's today exactly as `resolvePreset` does.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

export const STATEMENT_PRESETS = ['thisMonth', 'lastMonth', 'thisFy', 'lastFy', 'allTime', 'custom'] as const;
export type StatementPreset = (typeof STATEMENT_PRESETS)[number];
export const DEFAULT_PRESET: StatementPreset = 'thisFy';
const FY_START_MONTH = 4;

export interface StatementRow {
  readonly id: string;
  readonly entryDate: string;
  readonly entryType: string;
  readonly direction: 'debit' | 'credit';
  readonly amount: string;
  readonly note: string;
  readonly status: string;
  readonly runningBalance: string;
  readonly reason: string | null;
  /** The source document's number, e.g. INV/26-27/0001 — what the server's English note names. */
  readonly sourceNumber: string | null;
}
export interface Statement {
  readonly partyName: string;
  readonly opening: string;
  readonly closing: string;
  readonly debit: string;
  readonly credit: string;
  readonly writtenOff: { readonly debit: string; readonly credit: string } | null;
  readonly beforeOpening: boolean;
  readonly rows: StatementRow[];
  readonly nextCursor: string | null;
}
export interface StatementFilters {
  readonly dateFrom: string | null;
  readonly dateTo: string | null;
  readonly includeCorrections: boolean;
}

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export const resolvePreset = (preset: StatementPreset, today: string): { dateFrom: string | null; dateTo: string | null } => {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  const fy = month >= FY_START_MONTH ? year : year - 1;
  switch (preset) {
    case 'thisMonth':
      return { dateFrom: iso(year, month, 1), dateTo: iso(year, month, day) };
    case 'lastMonth': {
      const m = month === 1 ? 12 : month - 1;
      const y = month === 1 ? year - 1 : year;
      return { dateFrom: iso(y, m, 1), dateTo: iso(y, m, lastDayOf(y, m)) };
    }
    case 'thisFy':
      return { dateFrom: iso(fy, FY_START_MONTH, 1), dateTo: iso(year, month, day) };
    case 'lastFy':
      return { dateFrom: iso(fy - 1, FY_START_MONTH, 1), dateTo: iso(fy, FY_START_MONTH - 1, 31) };
    default:
      return { dateFrom: null, dateTo: null };
  }
};

export const getStatement = async (partyId: string, f: StatementFilters, cursor: string | null, signal?: AbortSignal): Promise<Statement> => {
  const { data } = await api.get(`/parties/${encodeURIComponent(partyId)}/statement`, {
    signal,
    // DEC-019: the Shop reads its own book (bills and the payments against them), never the Udhaar one.
    params: { book: 'shop', date_from: f.dateFrom || undefined, date_to: f.dateTo || undefined, include_corrections: f.includeCorrections ? 'true' : undefined, cursor: cursor || undefined },
  });
  const d = data.data as Wire;
  const totals = (d.totals ?? {}) as Wire;
  const wo = totals.written_off as Wire | undefined;
  return {
    partyName: str((d.party as Wire).name),
    opening: str(d.opening_balance) || '0.00',
    closing: str(d.closing_balance) || '0.00',
    debit: str(totals.debit) || '0.00',
    credit: str(totals.credit) || '0.00',
    writtenOff: wo ? { debit: str(wo.debit), credit: str(wo.credit) } : null,
    beforeOpening: !!d.has_entries_before_opening,
    rows: ((d.rows ?? []) as Wire[]).map((r) => ({
      id: str(r.id),
      entryDate: str(r.entry_date),
      entryType: str(r.entry_type),
      direction: r.direction === 'credit' ? 'credit' : 'debit',
      amount: str(r.amount),
      note: str(r.note),
      status: str(r.status),
      runningBalance: str(r.running_balance),
      reason: r.reason ? str(r.reason) : null,
      sourceNumber: r.source && (r.source as Wire).number ? str((r.source as Wire).number) : null,
    })),
    nextCursor: (data.meta?.has_more && data.meta?.next_cursor) || null,
  };
};

/** The web's `balanceDirection`. */
export const balanceDirection = (amount: string): 'receivable' | 'payable' | 'settled' => {
  const v = amount.trim();
  if (!v || /^-?0*\.?0*$/.test(v)) return 'settled';
  return v.startsWith('-') ? 'payable' : 'receivable';
};
export const unsigned = (amount: string): string => amount.replace(/^-/, '');

/** The web's `entryAmountView`: the words under a row's amount. */
export const amountLabelId = (direction: 'debit' | 'credit', entryType: string): string => {
  if (entryType === 'opening') return direction === 'debit' ? 'ledger.opening.theyOwe' : 'ledger.opening.iOwe';
  if (entryType === 'write_off') return 'ledger.entry.writtenOff';
  if (entryType === 'expense' && direction === 'credit') return 'ledger.entry.expenseOwed';
  return direction === 'debit' ? 'ledger.entry.gave' : 'ledger.entry.got';
};
const NARRATION: readonly (readonly [string, string])[] = [
  ['Purchase bill', 'ledger.source.purchase_bill'],
  ['Credit note', 'ledger.source.credit_note'],
  ['Invoice', 'ledger.source.invoice'],
  ['Receipt', 'ledger.source.receipt'],
  ['Payment', 'ledger.source.payment'],
];
/**
 * Dev's `localiseNarration`: the server writes "Invoice INV/…" in English on
 * purpose (reports and support search for it); the merchant reads it in
 * their language. Only a note that starts with a known word AND the row's own
 * document number is rewritten — anything else is the merchant's own words.
 */
export const localiseNarration = (note: string, number: string | null, t: (id: string) => string): string => {
  if (!number) return note;
  const voided = note.startsWith('Void ');
  const body = voided ? note.slice(5) : note;
  for (const [word, id] of NARRATION) if (body.startsWith(`${word} ${number}`)) return `${voided ? `${t('ledger.source.void')} ` : ''}${t(id)}${body.slice(word.length)}`;
  return note;
};

/** The web's `rowTitleId`: the opening by its type, otherwise the merchant's note, else the type's words. */
export const rowTitleId = (row: StatementRow): string | null => {
  if (row.entryType === 'opening') return 'ledger.entry.type.opening';
  return row.note.trim() ? null : `ledger.entry.type.${row.entryType}`;
};
