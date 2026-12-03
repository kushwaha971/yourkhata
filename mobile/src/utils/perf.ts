/**
 * One log line when a screen has its data — `[ready] moneybook` — so the device
 * e2e can time the app on the phone's own clock. A uiautomator dump takes about
 * 2.5 s on an emulator, so polling the screen times the harness, not the app.
 * Once per screen per process: a refresh or a later page is not a first paint.
 */
const marked = new Set<string>();

export const markReady = (screen: string): void => {
  if (marked.has(screen)) return;
  marked.add(screen);
  console.info(`[ready] ${screen}`);
};
