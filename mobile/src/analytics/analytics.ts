import { AppState, Platform } from 'react-native';

import { POSTHOG } from '../config/posthog';

/**
 * Product analytics for the phone, by the website's rules (DEC-017,
 * `frontend/src/analytics/analyticsRules.ts`), sent to PostHog's own capture
 * API with `fetch` — no SDK, so no new package (ADR-021).
 *
 * What it may be told, and nothing else:
 *  - who: the account id only — never a name, mobile number or business name;
 *  - where: the screen's NAME (`moneybook/person`), never an id, a search or
 *    anything typed;
 *  - which business: its id, the person's role and the app in front.
 *
 * It runs only in a release build with a project key (`src/config/posthog.ts`,
 * written at build time from `POSTHOG_KEY`). A debug build, a test and a build
 * without a key send nothing. Events wait in memory and go in one batch; if the
 * network is down they are dropped — the app never waits on analytics.
 */
type Props = Record<string, string | number | boolean | readonly string[]>;
interface Event {
  readonly event: string;
  readonly properties: Props & { readonly distinct_id: string; readonly $lib: string };
  readonly timestamp: string;
}

const MAX_QUEUE = 100;
const FLUSH_AT = 20;
const FLUSH_MS = 30_000;

let distinctId = `anon-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
let identified = false;
let context: Props = {};
let queue: Event[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let lastScreen = '';
let watching = false;

/** Going to the background sends what is waiting: the phone may kill the app there. */
const watchBackground = (): void => {
  if (watching) return;
  watching = true;
  AppState.addEventListener('change', (next) => {
    if (next !== 'active') void flush();
  });
};

/** On only in a release build that was given a key. */
export const analyticsOn = (): boolean => !__DEV__ && !!POSTHOG.key;

const base = (): Props => ({
  $os: Platform.OS,
  $os_version: String(Platform.Version),
  $app_version: POSTHOG.appVersion,
  ...context,
});

/** A screen name as analytics may hold it: letters, digits, `/`, `_`, `-` only. */
export const cleanScreen = (name: string): string => name.replace(/[^A-Za-z0-9/_-]/g, '').slice(0, 80);

export const capture = (event: string, properties: Props = {}): void => {
  if (!analyticsOn()) return;
  watchBackground();
  queue.push({
    event,
    properties: { ...base(), ...properties, distinct_id: distinctId, $lib: 'yourkhata-rn' },
    timestamp: new Date().toISOString(),
  });
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  if (queue.length >= FLUSH_AT) void flush();
  else timer ??= setTimeout(() => void flush(), FLUSH_MS);
};

/** Who is using the app — the account id and nothing that names them. */
export const identify = (userId: string, business: { id: string; role: string } | null, locale: string): void => {
  if (!analyticsOn()) return;
  const anon = distinctId;
  distinctId = userId;
  context = business ? { business_id: business.id, role: business.role } : {};
  if (!identified || anon !== userId) {
    capture('$identify', { $anon_distinct_id: anon, $set: { locale } } as unknown as Props);
    identified = true;
  }
};

/** Signed out: a fresh anonymous id, so the next person on this phone is not joined to the last. */
export const reset = (): void => {
  distinctId = `anon-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  identified = false;
  context = {};
  lastScreen = '';
};

/** A screen came to the front. Repeats of the same screen are one view. */
export const screen = (name: string): void => {
  const clean = cleanScreen(name);
  if (!clean || clean === lastScreen) return;
  lastScreen = clean;
  capture('$screen', { $screen_name: clean });
};

export const flush = async (): Promise<void> => {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!queue.length || !analyticsOn()) return;
  const batch = queue;
  queue = [];
  try {
    await fetch(`${POSTHOG.host}/batch/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: POSTHOG.key, batch }),
    });
  } catch {
    // Offline or blocked: the app works exactly the same, and these are dropped.
  }
};

/** For tests only. */
export const __state = () => ({ queue, distinctId, context, lastScreen });
