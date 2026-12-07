import cases from './schemeCases.json';
import { applySchemes, nearestOffer, type SchemeLineInput, type SchemeRule } from './schemes';

/** The phone must apply a scheme exactly as the server and the web do: the same shared cases. */
describe('applySchemes, held to dev’s schemeCases.json', () => {
  for (const c of (cases as unknown as { cases: { name: string; schemes: SchemeRule[]; lines: SchemeLineInput[]; discounts: unknown[]; free: unknown[] }[] }).cases) {
    it(c.name, () => {
      expect(applySchemes(c.lines, c.schemes)).toEqual({ discounts: c.discounts, free: c.free });
    });
  }
});

describe('nearestOffer', () => {
  it('names the percent scheme the bill is closest to and what is short', () => {
    const lines = [{ item_id: 'a', qty: '3', unit_price: '500', unit_code: 'BOX' }];
    const schemes: SchemeRule[] = [
      { code: 'FAR', rule: 'percent', item_id: null, amount: '5', min_bill: '5000' },
      { code: 'NEAR', rule: 'percent', item_id: null, amount: '2', min_bill: '2000' },
    ];
    expect(nearestOffer(lines, schemes)).toEqual({ scheme: schemes[1], short: '500.00' });
  });
  it('offers nothing once the bill is over the line', () => {
    expect(nearestOffer([{ item_id: 'a', qty: '5', unit_price: '500', unit_code: 'BOX' }], [{ code: 'X', rule: 'percent', item_id: null, amount: '2', min_bill: '2000' }])).toBeNull();
  });
});
