import { uuid4 } from './uuid';

/** Dev's server refuses a client_key it cannot parse as a UUID. */
it('makes version-4 UUIDs that differ each time', () => {
  const a = uuid4();
  expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(uuid4()).not.toBe(a);
});
