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

/** "2:40 pm" in India for an ISO date-time, whatever the phone's zone. */
export const timeOfDay = (isoDateTime: string): string => {
  const at = new Date(Date.parse(isoDateTime) + 5.5 * 3600 * 1000);
  const h = at.getUTCHours();
  const m = String(at.getUTCMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
};

const WEEKDAYS = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
} as const;
const MONTHS = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'],
} as const;

/**
 * "Tuesday, 24 Nov" / "मंगलवार, 24 नव" for a `YYYY-MM-DD`. Its own names, not
 * `toLocaleDateString`: Hermes carries no Hindi calendar data and printed the
 * English day on a Hindi screen (emulator).
 */
export const longDay = (iso: string, locale: 'en' | 'hi'): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${WEEKDAYS[locale][weekday]}, ${d} ${MONTHS[locale][m - 1]}`;
};
