import { api } from '../../../api/client';

/** Dev's `expiryService.ts`: batches with stock that have expired or soon will, earliest first. */
export type ExpiryWindow = 'expired' | '30' | '60' | '90';
export interface ExpiryRow {
  readonly item: { readonly id: string; readonly name: string };
  readonly batchNo: string;
  readonly expiry: string;
  readonly days: number;
  readonly qty: string;
  readonly value: string | null;
  readonly supplier: string | null;
  readonly purchaseId: string | null;
}
export const getExpiry = async (within: ExpiryWindow, signal?: AbortSignal): Promise<{ rows: readonly ExpiryRow[]; counts: Record<ExpiryWindow, number> }> => {
  const { data } = await api.get('/stock/expiry', { params: { within }, signal });
  return {
    rows: (data.data as Record<string, unknown>[]).map((r) => ({
      item: r.item as ExpiryRow['item'], batchNo: String(r.batch_no ?? ''), expiry: String(r.expiry), days: Number(r.days), qty: String(r.qty),
      value: (r.value as string | undefined) ?? null, supplier: (r.supplier as string | null) ?? null, purchaseId: (r.purchase_id as string | null | undefined) ?? null,
    })),
    counts: data.meta?.counts ?? { expired: 0, '30': 0, '60': 0, '90': 0 },
  };
};
