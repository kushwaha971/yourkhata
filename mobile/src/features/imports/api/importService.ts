import { api } from '../../../api/client';
import { asText } from '../../exports/api/exportService';
import type { PickedPhoto } from '../../../native/media';

/** The kinds the phone imports: the same jobs as dev's /imports?kind=… (IMP-01). */
export type ImportKind = 'students' | 'loans';
export type ImportStatus = 'uploaded' | 'validating' | 'ready' | 'importing' | 'completed' | 'failed' | 'cancelled';

export interface ImportProblem {
  readonly row: number | null;
  readonly column: string;
  readonly message: string;
}

export interface ImportJob {
  readonly id: string;
  readonly kind: ImportKind;
  readonly status: ImportStatus;
  readonly totalRows: number;
  readonly validRows: number;
  readonly errorRows: number;
  readonly duplicates: number;
  readonly errors: readonly ImportProblem[];
  readonly errorsTotal: number;
  readonly totals: Readonly<Record<string, string>>;
  readonly summary: Readonly<Record<string, number | string>> | null;
  readonly canCommit: boolean;
  readonly failure: string | null;
}

/** The statuses a job can still leave; the phone polls while it is in one (dev's LIVE_STATUSES, less `ready`). */
export const BUSY: readonly ImportStatus[] = ['uploaded', 'validating', 'importing'];

type Raw = Record<string, unknown>;
const toProblem = (e: Raw): ImportProblem => ({
  row: typeof e.row === 'number' ? e.row : null,
  column: String(e.column ?? e.field ?? ''),
  message: String(e.message ?? e.detail ?? ''),
});
export const toJob = (d: Raw): ImportJob => ({
  id: String(d.id),
  kind: d.kind as ImportKind,
  status: d.status as ImportStatus,
  totalRows: Number(d.total_rows ?? 0),
  validRows: Number(d.valid_rows ?? 0),
  errorRows: Number(d.error_rows ?? 0),
  duplicates: Number(d.duplicates ?? 0),
  errors: ((d.errors as Raw[] | undefined) ?? []).map(toProblem),
  errorsTotal: Number(d.errors_total ?? 0),
  totals: (d.totals as Record<string, string> | undefined) ?? {},
  summary: (d.summary as Record<string, number | string> | null | undefined) ?? null,
  canCommit: d.can_commit === true,
  failure: ((d.error as Raw | null | undefined)?.message as string | undefined) ?? null,
});

/** `POST /imports` with the file: the server checks it in the background and the job says when it is ready. */
export const uploadImport = async (kind: ImportKind, file: PickedPhoto): Promise<ImportJob> => {
  const body = new FormData();
  body.append('kind', kind);
  body.append('file', { uri: file.uri, name: file.name, type: 'text/csv' } as unknown as Blob);
  return toJob((await api.post('/imports', body, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 })).data.data);
};

export const getImport = async (id: string, signal?: AbortSignal): Promise<ImportJob> =>
  toJob((await api.get(`/imports/${encodeURIComponent(id)}`, { signal })).data.data);

/**
 * Import the good rows (dev's QA B33 `skip_errors`: the rows with problems stay
 * in the problem file) and skip rows the book already has (B28), so the same
 * register imported twice never doubles a student or a loan.
 */
export const commitImport = async (id: string, skipErrors: boolean, idempotencyKey: string): Promise<ImportJob> =>
  toJob((await api.post(`/imports/${encodeURIComponent(id)}/commit`, { skip_errors: skipErrors, duplicates: 'skip' }, { headers: { 'Idempotency-Key': idempotencyKey } })).data.data);

export const cancelImport = async (id: string): Promise<ImportJob> =>
  toJob((await api.post(`/imports/${encodeURIComponent(id)}/cancel`, {})).data.data);

/** The kind's template, the file a merchant fills in (`/imports/templates/{kind}.csv`). */
export const importTemplate = async (kind: ImportKind): Promise<string> =>
  String((await api.get<string>(`/imports/templates/${kind}.csv`, asText)).data);

/** The rows with problems marked, to fix in the sheet (409 when there are none). */
export const importErrorFile = async (id: string): Promise<string> =>
  String((await api.get<string>(`/imports/${encodeURIComponent(id)}/errors.csv`, asText)).data);
