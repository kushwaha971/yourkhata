import type { SessionTenant } from '../../auth/types';
import { appOf, filterByName, groupBusinesses, needsSearch } from './businessDisplay';

const tenant = (over: Partial<SessionTenant>): SessionTenant => ({
  id: 't', membershipId: 'm', name: 'Shop', role: 'owner', isDefault: false, primaryApp: '', status: 'active', tenantStatus: 'active', ...over,
});

describe('groupBusinesses', () => {
  /** An invitation listed as a business would switch into a place the person has not joined. */
  it('keeps invitations and suspended businesses out of the openable groups', () => {
    const g = groupBusinesses([
      tenant({ id: 'a', role: 'owner' }),
      tenant({ id: 'b', role: 'staff' }),
      tenant({ id: 'c', status: 'invited' }),
      tenant({ id: 'd', tenantStatus: 'suspended' }),
    ]);
    expect(g.owned.map((t) => t.id)).toEqual(['a']);
    expect(g.working.map((t) => t.id)).toEqual(['b']);
    expect(g.invited.map((t) => t.id)).toEqual(['c']);
    expect(g.suspended.map((t) => t.id)).toEqual(['d']);
  });
});

describe('the hub search', () => {
  it('appears above eight businesses and not before', () => {
    expect(needsSearch(8)).toBe(false);
    expect(needsSearch(9)).toBe(true);
  });

  it('matches a name however it is cased or spaced', () => {
    const list = [tenant({ id: 'a', name: 'Sharma  Kirana Store' }), tenant({ id: 'b', name: 'Gupta Finance' })];
    expect(filterByName(list, '  sharma kirana ').map((t) => t.id)).toEqual(['a']);
    expect(filterByName(list, '')).toHaveLength(2);
  });
});

describe('appOf', () => {
  /** Money Book is the person's own, so it never names a business's app. */
  it('names the starred app, else the first business app, else Business', () => {
    expect(appOf(tenant({ primaryApp: 'library' }), ['shop'])).toBe('library');
    expect(appOf(tenant({}), ['khata', 'lending'])).toBe('lending');
    expect(appOf(tenant({}), undefined)).toBe('shop');
  });
});
