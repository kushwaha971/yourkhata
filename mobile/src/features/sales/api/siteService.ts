import { api } from '../../../api/client';

/** Dev's `siteService.ts`: one contractor, many sites, each with its own bills and dues. */
export interface ContractorSite {
  readonly id: string;
  readonly name: string;
  readonly party: { readonly id: string; readonly name: string; readonly mobile: string | null };
  readonly bills: number;
  readonly last_bill: string | null;
  readonly due: string;
  readonly days_late: number;
  readonly credit_limit: string | null;
}
export interface SiteList {
  readonly sites: readonly ContractorSite[];
  readonly to_collect: string;
  readonly open: number;
}
export interface SiteBill {
  readonly id: string;
  readonly number: string;
  readonly date: string;
  readonly total: string;
  readonly due: string;
  readonly status: string;
}
export interface SiteDetail extends ContractorSite {
  readonly bill_rows: readonly SiteBill[];
}
export const listSites = async (params: { q?: string; party?: string }, signal?: AbortSignal): Promise<SiteList> =>
  (await api.get('/sales/sites', { signal, params })).data.data;
export const getSite = async (id: string, signal?: AbortSignal): Promise<SiteDetail> => (await api.get(`/sales/sites/${id}`, { signal })).data.data;
export const createSite = async (body: { party_id: string; name: string }, clientKey: string): Promise<ContractorSite> =>
  (await api.post('/sales/sites', { ...body, client_key: clientKey })).data.data;
