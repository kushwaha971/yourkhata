import { api } from '../../../api/client';

/** Dev's `schemeService.ts`: a company's offers, applied on bills, and what to claim back. */
export type SchemeRuleKind = 'free' | 'per_unit' | 'percent';
export interface SchemeRow {
  readonly id: string;
  readonly code: string;
  readonly company: string;
  readonly rule: SchemeRuleKind;
  readonly item: { readonly id: string; readonly name: string; readonly unit: string } | null;
  readonly item_id: string | null;
  readonly buy_qty?: string | null;
  readonly free_qty?: string | null;
  readonly amount?: string | null;
  readonly min_bill?: string | null;
  readonly valid_from: string;
  readonly valid_till: string;
  readonly active: boolean;
  readonly status: 'running' | 'waiting' | 'ended' | 'stopped';
  readonly free_given: string;
  readonly off_given: string;
  readonly claim: string;
}
export interface SchemeList {
  readonly schemes: readonly SchemeRow[];
  readonly claims: readonly { readonly company: string; readonly claim: string }[];
}
export interface NewScheme {
  readonly client_key: string;
  readonly code: string;
  readonly company: string;
  readonly rule: SchemeRuleKind;
  readonly item_id: string | null;
  readonly buy_qty?: string;
  readonly free_qty?: string;
  readonly amount?: string;
  readonly min_bill?: string;
  readonly valid_from: string;
  readonly valid_till: string;
}
export const listSchemes = async (q: string, signal?: AbortSignal): Promise<SchemeList> => (await api.get('/sales/schemes', { signal, params: { q } })).data.data;
export const createScheme = async (body: NewScheme): Promise<SchemeRow> => (await api.post('/sales/schemes', body)).data.data;
export const setSchemeActive = async (id: string, active: boolean): Promise<SchemeRow> => (await api.patch(`/sales/schemes/${id}`, { active })).data.data;

/** The schemes running on a date, for the new bill's preview (dev's `runningSchemes`). */
export const runningSchemes = async (on: string, signal?: AbortSignal): Promise<readonly SchemeRow[]> =>
  (await api.get('/sales/schemes/running', { signal, params: { on } })).data.data;
