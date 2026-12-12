import { api } from '../../../api/client';

/**
 * Business days, dev's `calendarService.ts` on the phone: the closed weekdays
 * and the dated closures (holidays) that due dates and reminders skip.
 * 0 = Monday, as the server numbers them.
 */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const WEEKDAYS: readonly Weekday[] = [0, 1, 2, 3, 4, 5, 6];

export interface ClosedDay {
  readonly id: string;
  readonly date: string;
  readonly reason: string;
  readonly module: string | null;
}

export interface BusinessDays {
  readonly rows: readonly ClosedDay[];
  readonly closedWeekdays: readonly Weekday[];
  /** Apps with days of their own; sent back untouched, the phone does not edit them. */
  readonly moduleWeekdays: Readonly<Record<string, readonly Weekday[]>>;
  /** The apps that read the calendar, for "Applies to". */
  readonly readers: readonly string[];
}

type Wire = Readonly<Record<string, unknown>>;

const toDay = (w: Wire): ClosedDay => ({
  id: String(w.id),
  date: String(w.date),
  reason: String(w.reason ?? ''),
  module: w.module ? String(w.module) : null,
});

export const CALENDAR_PATHS = {
  CLOSED: '/calendar/closed-days',
  CLOSED_ONE: (id: string) => `/calendar/closed-days/${encodeURIComponent(id)}`,
  WEEKDAYS: '/calendar/weekdays',
} as const;

export const listBusinessDays = async (range: { from: string; to: string }, signal?: AbortSignal): Promise<BusinessDays> => {
  const { data } = await api.get(CALENDAR_PATHS.CLOSED, { params: range, signal });
  const meta = (data.meta ?? {}) as Wire;
  return {
    rows: ((data.data ?? []) as Wire[]).map(toDay),
    closedWeekdays: (meta.closed_weekdays ?? []) as Weekday[],
    moduleWeekdays: (meta.module_weekdays ?? {}) as Record<string, Weekday[]>,
    readers: (meta.readers ?? []) as string[],
  };
};

/** A day or a run of up to 31; days already closed are skipped and counted. */
export const addClosedDays = async (draft: { from: string; to?: string; reason: string; module?: string }): Promise<{ added: number; skipped: number }> => {
  const { data } = await api.post(CALENDAR_PATHS.CLOSED, {
    from: draft.from,
    ...(draft.to ? { to: draft.to } : {}),
    reason: draft.reason,
    ...(draft.module ? { module: draft.module } : {}),
  });
  return { added: ((data.data ?? []) as unknown[]).length, skipped: Number((data.meta as Wire | undefined)?.skipped_existing ?? 0) };
};

export const removeClosedDay = async (id: string): Promise<void> => {
  await api.delete(CALENDAR_PATHS.CLOSED_ONE(id));
};

export const saveWeekdays = async (value: readonly Weekday[], modules: Readonly<Record<string, readonly Weekday[]>>): Promise<readonly Weekday[]> => {
  const { data } = await api.put(CALENDAR_PATHS.WEEKDAYS, { value, modules });
  return ((data.data as Wire)?.value ?? value) as Weekday[];
};

/** Close or open one weekday; a change that would close all seven is refused (BR-2). */
export const toggleWeekday = (days: readonly Weekday[], day: Weekday): readonly Weekday[] => {
  const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day];
  return next.length >= WEEKDAYS.length ? days : [...next].sort((a, b) => a - b);
};
