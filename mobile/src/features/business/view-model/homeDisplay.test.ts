import type { HomeData } from '../types';
import { needsRows, setupRows, someNames } from './homeDisplay';

const t = (id: string, v?: Record<string, unknown>) => (v ? `${id} ${JSON.stringify(v)}` : id);
const home = (over: Partial<HomeData> = {}): HomeData => ({
  tiles: {},
  bills: [],
  lowStockNames: [],
  firstUse: { hasParty: true, hasItem: true, hasDocument: true },
  ...over,
});

describe('needsRows', () => {
  /** "0 items running low" is a worry the screen invented. */
  it('draws a row only for a figure the server sent that is not zero', () => {
    expect(needsRows(home({ tiles: { lowStock: { count: 0, outCount: 0 }, overdue: { count: 0, amount: '0.00' } } }), t)).toEqual([]);
    const rows = needsRows(home({ tiles: { overdue: { count: 3, amount: '12750.00' }, salesOrders: { count: 1, amount: '0' }, challans: { count: 1, amount: '0' } } }), t);
    expect(rows.map((r) => r.key)).toEqual(['overdue', 'deliver']);
    expect(rows[0].sub).toContain('₹12,750');
    expect(rows[1].title).toContain('"count":2');
  });
});

describe('someNames', () => {
  it('names two items, then how many more', () => {
    expect(someNames(['Toor dal', 'Sugar 1 kg', 'Rice'], 6, t)).toBe('app.home.andMore {"names":"Toor dal, Sugar 1 kg","count":4}');
    expect(someNames(['Toor dal'], 1, t)).toBe('Toor dal');
  });
});

describe('setupRows', () => {
  it('shows the checklist until there is a party, an item and a bill, counting shop details as done', () => {
    expect(setupRows(home(), t)).toBeNull();
    const rows = setupRows(home({ firstUse: { hasParty: true, hasItem: false, hasDocument: false } }), t);
    expect(rows?.filter((r) => r.done).map((r) => r.key)).toEqual(['shop', 'parties']);
  });
});
