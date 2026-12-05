import { api } from '../../../api/client';

/** Dev's GST summary read (`/reports/gst-summary`), the parts a shopkeeper acts on. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export interface GstRate {
  readonly key: string;
  readonly taxCode: string;
  readonly taxRate: string;
  readonly isInterState: boolean;
  readonly taxable: string;
  readonly tax: string;
  readonly count: number;
}
export interface GstSummary {
  readonly net: { readonly total: string; readonly outputTax: string; readonly itc: string } | null;
  readonly outward: { readonly rows: GstRate[]; readonly taxable: string } | null;
  readonly inward: { readonly rows: GstRate[]; readonly taxable: string } | null;
  readonly composition: { readonly turnover: string; readonly rate: string; readonly tax: string } | null;
  readonly exceptions: { readonly id: string; readonly number: string; readonly party: string; readonly message: string }[];
  readonly gstType: string;
  readonly documentCount: number;
  readonly gstr3bDue: string;
}

const sum = (...v: unknown[]) => v.reduce<number>((a, x) => a + (Number(s(x)) || 0), 0).toFixed(2);
const rates = (raw: unknown): { rows: GstRate[]; taxable: string } | null => {
  if (!raw || typeof raw !== 'object') return null;
  const sec = raw as Wire;
  return {
    rows: ((sec.rows ?? []) as Wire[]).map((r, i) => ({
      key: `${s(r.tax_code)}-${s(r.tax_rate)}-${String(r.is_inter_state)}-${String(r.itc_eligible)}-${i}`,
      taxCode: s(r.tax_code),
      taxRate: s(r.tax_rate),
      isInterState: Boolean(r.is_inter_state),
      taxable: s(r.taxable_value) || '0.00',
      tax: sum(r.cgst, r.sgst, r.igst, r.cess),
      count: Number(r.invoice_count ?? r.bill_count ?? 0),
    })),
    taxable: s(((sec.total ?? {}) as Wire).taxable_value) || '0.00',
  };
};

export const getGstSummary = async (f: { dateFrom: string; dateTo: string }, signal?: AbortSignal): Promise<GstSummary> => {
  const { data } = await api.get('/reports/gst-summary', { signal, params: { date_from: f.dateFrom, date_to: f.dateTo } });
  const d = data.data as Wire;
  const meta = (data.meta ?? {}) as Wire;
  const g3 = d.gstr3b as Wire | undefined;
  const net = g3 ? ((g3.net_payable ?? {}) as Wire) : null;
  const comp = d.composition as Wire | undefined;
  return {
    net: net ? { total: s(net.total) || '0.00', outputTax: s(net.output_tax) || '0.00', itc: s(net.itc) || '0.00' } : null,
    outward: rates(((d.outward ?? {}) as Wire).by_rate),
    inward: rates(((d.inward ?? {}) as Wire).by_rate),
    composition: comp ? { turnover: s(comp.turnover), rate: s(comp.rate), tax: s(comp.tax) } : null,
    exceptions: ((d.exceptions ?? []) as Wire[]).map((e) => ({ id: `${s(e.document_id)}-${s(e.issue_code)}`, number: s(e.number), party: s(e.party_name), message: s(e.message) })),
    gstType: s(meta.gst_type),
    documentCount: Number(meta.document_count ?? 0),
    gstr3bDue: s(((meta.filing_due_dates ?? {}) as Wire).gstr3b),
  };
};
