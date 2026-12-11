/**
 * Analytics must say nothing in a debug build or without a key, and when on
 * must never carry a name, number or id in a screen name (DEC-017 rule 3).
 */
const load = (key: string, dev: boolean) => {
  jest.resetModules();
  (global as unknown as { __DEV__: boolean }).__DEV__ = dev;
  jest.doMock('../config/posthog', () => ({ POSTHOG: { key, host: 'https://ph.test', appVersion: '1.0' } }));
  return require('./analytics') as typeof import('./analytics');
};

afterEach(() => {
  (global as unknown as { __DEV__: boolean }).__DEV__ = true;
});

test('a debug build sends nothing, even with a key', () => {
  const a = load('phc_abc', true);
  a.screen('moneybook/people');
  expect(a.analyticsOn()).toBe(false);
  expect(a.__state().queue).toHaveLength(0);
});

test('a release build without a key sends nothing', () => {
  const a = load('', false);
  a.screen('moneybook/people');
  expect(a.__state().queue).toHaveLength(0);
});

test('a release build with a key sends screens by name, the account id, and no repeats', async () => {
  const a = load('phc_abc', false);
  const fetchMock = jest.fn().mockResolvedValue({ ok: true });
  (global as { fetch: unknown }).fetch = fetchMock;
  a.identify('user-1', { id: 'biz-1', role: 'owner' }, 'hi');
  a.screen('moneybook/person');
  a.screen('moneybook/person');
  a.screen('moneybook/entry?id=42');
  await a.flush();
  const body = JSON.parse(fetchMock.mock.calls[0][1].body);
  expect(fetchMock.mock.calls[0][0]).toBe('https://ph.test/batch/');
  expect(body.api_key).toBe('phc_abc');
  const screens = body.batch.filter((e: { event: string }) => e.event === '$screen').map((e: { properties: { $screen_name: string } }) => e.properties.$screen_name);
  expect(screens).toEqual(['moneybook/person', 'moneybook/entryid42']);
  expect(body.batch.every((e: { properties: { distinct_id: string; business_id: string } }) => e.properties.distinct_id === 'user-1' && e.properties.business_id === 'biz-1')).toBe(true);
  const keys = JSON.stringify(body.batch.map((e: { properties: object }) => Object.keys(e.properties)));
  expect(keys).not.toMatch(/"(name|mobile|email|business_name)"/);
});

test('signing out starts a fresh anonymous id', () => {
  const a = load('phc_abc', false);
  a.identify('user-1', null, 'en');
  a.reset();
  expect(a.__state().distinctId).toMatch(/^anon-/);
});

test('a failed send never throws into the app', async () => {
  const a = load('phc_abc', false);
  (global as { fetch: unknown }).fetch = jest.fn().mockRejectedValue(new Error('offline'));
  a.screen('business/home');
  await expect(a.flush()).resolves.toBeUndefined();
});
