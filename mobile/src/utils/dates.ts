/**
 * Calendar days as the web counts them (`frontend/src/utils/{dates,calendarDays}.ts`).
 * "Today" is the business's day in India (ADR-011), not the phone's: a phone
 * set to another zone must not call yesterday's entry "Today".
 */
const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

/** Today in Asia/Kolkata as `YYYY-MM-DD`, by arithmetic — India has no daylight saving. */
export const todayIst = (now: Date = new Date()): string =>
  new Date(now.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** Whole calendar days from one ISO date to another. */
export const daysBetweenIso = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
