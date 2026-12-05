import { api } from '../../../api/client';

/**
 * LED-09 — the web's `agingService.ts`: one page of `/ledger/aging`, the
 * tenant's position from `/ledger/summary`, and the tag names `/parties/tags`
 * offers for the filter. Same parameters, same defaults (oldest first).
 */
export const AGING_BUCKETS = ['0_30', '31_60', '61_90', '90_plus'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];
export type AgingKind = 'receivable' | 'payable';
export type AgingAmounts = Readonly<Record<AgingBucket | 'total', string>>;
export interface AgingRow {
  readonly partyId: string;
  readonly partyName: string;
  readonly amounts: AgingAmounts;
}
export interface AgingPage {
  readonly rows: AgingRow[];
  readonly totals: AgingAmounts;
  readonly asOf: string;
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
}
export interface AgingFilters {
  readonly kind: AgingKind;
  readonly asOf: string;
  readonly tag: string | null;
  readonly ordering: string;
  readonly page: number;
}
export const DEFAULT_ORDERING = '-90_plus';
export const AGING_ORDERINGS = ['-90_plus', '-total', 'name'] as const;

type Wire = Readonly<Record<string, unknown>>;
const toAmounts = (source: Wire | undefined): AgingAmounts => {
  const out: Record<string, string> = { total: String(source?.total ?? '0.00') };
  for (const b of AGING_BUCKETS) out[b] = String(source?.[b] ?? '0.00');
  return out as AgingAmounts;
};

export const getLedgerAging = async (f: AgingFilters, signal?: AbortSignal): Promise<AgingPage> => {
  const { data } = await api.get('/ledger/aging', {
    signal,
    params: { type: f.kind, as_of: f.asOf || undefined, tag: f.tag || undefined, ordering: f.ordering || undefined, page: f.page > 1 ? f.page : undefined },
  });
  const meta = data.meta as Wire;
  return {
    rows: (data.data as Wire[]).map((r) => {
      const party = r.party as { id: string; name: string };
      return { partyId: party.id, partyName: party.name, amounts: toAmounts(r) };
    }),
    totals: toAmounts(meta.totals as Wire),
    asOf: String(meta.as_of ?? f.asOf),
    page: Number(meta.page ?? 1),
    pageSize: Number(meta.page_size ?? 25),
    total: Number(meta.total ?? 0),
  };
};

export const getLedgerSummary = async (signal?: AbortSignal): Promise<{ receivable: string; payable: string }> => {
  const { data } = await api.get('/ledger/summary', { signal });
  return { receivable: String(data.data.receivable), payable: String(data.data.payable) };
};

export const getTagNames = async (signal?: AbortSignal): Promise<string[]> => {
  const { data } = await api.get('/parties/tags', { signal });
  return ((data.data ?? []) as Wire[]).map((t) => String(t.name));
};

/** The oldest bucket with money in it — the one fact a phone row has room for (web `oldestBucket`). */
export const hasAmount = (value: string): boolean => !/^-?0*\.?0*$/.test(value.trim());
export const oldestBucket = (a: AgingAmounts): { bucket: AgingBucket; amount: string } | null => {
  const bucket = [...AGING_BUCKETS].reverse().find((k) => hasAmount(a[k]));
  return bucket ? { bucket, amount: a[bucket] } : null;
};
