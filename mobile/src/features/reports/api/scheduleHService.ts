import { api } from '../../../api/client';

/** Dev's `scheduleHService.ts`: `GET /reports/schedule-h`, a medical store's Schedule H register. */
export interface ScheduleHRow {
  readonly id: string;
  readonly date: string;
  readonly number: string | null;
  readonly customer: string | null;
  readonly medicines: readonly { name: string; schedule: string; qty: string; unitCode: string }[];
  readonly doctor: string | null;
  readonly patient: string | null;
}
type Wire = Readonly<Record<string, unknown>>;
const sn = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export const getScheduleH = async (range: { dateFrom: string; dateTo: string }, signal?: AbortSignal): Promise<{ rows: ScheduleHRow[]; bills: number; withoutDoctor: number }> => {
  const { data } = await api.get('/reports/schedule-h', { signal, params: { date_from: range.dateFrom, date_to: range.dateTo } });
  const counts = ((data.meta ?? {}).counts ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map((w) => ({
      id: String(w.id),
      date: String(w.date ?? ''),
      number: sn(w.number),
      customer: sn(w.customer),
      medicines: ((w.medicines ?? []) as Wire[]).map((m) => ({ name: String(m.name ?? ''), schedule: String(m.schedule ?? ''), qty: String(m.qty ?? ''), unitCode: String(m.unit_code ?? '') })),
      doctor: sn(w.doctor),
      patient: sn(w.patient),
    })),
    bills: Number(counts.bills ?? 0),
    withoutDoctor: Number(counts.without_doctor ?? 0),
  };
};
