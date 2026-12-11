import { api } from '../../../api/client';

/**
 * Dev's `imports/api/exportService.ts` (IMP-02): `?format=csv` on the list the
 * person is looking at, with its own filters — a file for up to 5,000 rows, a
 * 202 with a job above them — and the stored file of a job once it is ready.
 *
 * `Accept` names the CSV for the reason dev's comment gives: DRF picks the
 * renderer from `?format=csv` and then checks it against Accept, and the
 * shared client asks for JSON only (406). JSON stays acceptable for the 202
 * and for refusals. The body is read as TEXT: the phone has no file system
 * package (ADR-021), so the CSV is handed to the share sheet as it came.
 */
export const EXPORT_ACCEPT = 'text/csv, application/json';
const FILENAME = /filename="?([^";]+)"?/i;

export type ListExport =
  | { readonly kind: 'file'; readonly csv: string; readonly filename: string }
  | { readonly kind: 'queued'; readonly exportId: string; readonly rowCount: number };

export type ExportStatus = 'pending' | 'running' | 'ready' | 'failed' | 'expired';

/**
 * A CSV stays text; a JSON answer — the 202's job, or a refusal — is parsed,
 * here and not later, because a refusal is turned into the app's error (the
 * server's own sentence, "Too many requests…") by the client's interceptor
 * before any caller sees it: dev's `unwrapBlobError`, done at the source.
 */
const readBody = (d: unknown, headers?: unknown): unknown => {
  const type = String((headers as { get?: (k: string) => unknown } | undefined)?.get?.('content-type') ?? (headers as Record<string, unknown> | undefined)?.['content-type'] ?? '');
  // A CSV never starts with "{", so a JSON body is known by its first character too.
  if (typeof d !== 'string' || !(/json/.test(type) || d.trimStart().startsWith('{'))) return d;
  try {
    return JSON.parse(d) as unknown;
  } catch {
    return d;
  }
};
export const asText = { responseType: 'text' as const, transformResponse: readBody, timeout: 120_000, headers: { Accept: EXPORT_ACCEPT } };

export const requestListExport = async (path: string, params: Readonly<Record<string, unknown>>): Promise<ListExport> => {
  const res = await api.get<unknown>(path, { ...asText, params: { ...params, page: undefined, page_size: undefined, format: 'csv' } });
  if (res.status === 202) {
    const body = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as { data: { export_id: string; row_count: number } };
    return { kind: 'queued', exportId: body.data.export_id, rowCount: body.data.row_count };
  }
  const filename = FILENAME.exec(String(res.headers['content-disposition'] ?? ''))?.[1] ?? 'yourkhata-export.csv';
  return { kind: 'file', csv: String(res.data), filename };
};

/** GET /reports/exports/{id} — the poll (FR-14). */
export const getExportStatus = async (id: string): Promise<ExportStatus> => {
  const { data } = await api.get(`/reports/exports/${encodeURIComponent(id)}`);
  return (data.data?.status ?? 'pending') as ExportStatus;
};

/** The stored file of a ready job. */
export const downloadExport = async (id: string): Promise<string> =>
  String((await api.get<string>(`/reports/exports/${encodeURIComponent(id)}/download`, asText)).data);
