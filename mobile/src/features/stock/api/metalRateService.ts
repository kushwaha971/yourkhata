import { api } from '../../../api/client';

/** Dev's `metalRateService.ts`: today's per-gram rates, and yesterday's to compare. */
export const PURITIES = ['gold_24k', 'gold_22k', 'gold_18k', 'silver'] as const;
export type Purity = (typeof PURITIES)[number];
export type RateFigures = Readonly<Record<Purity, string | null>>;
export interface DayRate {
  readonly day: string;
  readonly rates: RateFigures;
  readonly setBy: string;
  readonly setAt: string;
}
export interface TodayRates {
  readonly day: string;
  readonly today: DayRate | null;
  readonly yesterday: DayRate | null;
}
type Dto = { day: string; rates: RateFigures; set_by: string; set_at: string } | null;
const toDay = (r: Dto): DayRate | null => (r ? { day: r.day, rates: r.rates, setBy: r.set_by, setAt: r.set_at } : null);
const toToday = (d: { day: string; today: Dto; yesterday: Dto }): TodayRates => ({ day: d.day, today: toDay(d.today), yesterday: toDay(d.yesterday) });

export const getTodayRates = async (signal?: AbortSignal): Promise<TodayRates> =>
  toToday((await api.get('/metal-rates/today', { signal })).data.data);
export const saveTodayRates = async (rates: RateFigures): Promise<TodayRates> =>
  toToday((await api.put('/metal-rates/today', rates)).data.data);
