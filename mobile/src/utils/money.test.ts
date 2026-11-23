import { absMoney, formatInr, isNegativeAmount } from './money';

/**
 * The app groups money itself instead of trusting the phone's ICU data. These
 * cases are the web's `formatInr` outputs, so the two apps print one figure
 * one way — the web has met `₹2800.00`-versus-`₹2,800.00` five times.
 */
describe('formatInr', () => {
  it.each([
    ['0', '₹0.00'],
    ['5', '₹5.00'],
    ['999.9', '₹999.90'],
    ['1000', '₹1,000.00'],
    ['123456.5', '₹1,23,456.50'],
    ['12345678.00', '₹1,23,45,678.00'],
    ['-2800', '-₹2,800.00'],
  ])('%s → %s (Indian 2-2-3 grouping)', (input, out) => {
    expect(formatInr(input)).toBe(out);
  });

  it('rounds half-up on the third decimal, carrying into the rupees', () => {
    expect(formatInr('1.005')).toBe('₹1.01');
    expect(formatInr('999.995')).toBe('₹1,000.00');
  });

  /** A Number would lose this; the string path must not. */
  it('keeps every digit of a figure past 2^53', () => {
    expect(formatInr('98765432109876543.21')).toBe('₹98,76,54,32,10,98,76,543.21');
  });

  it('says — for no value, and never signs a zero', () => {
    expect(formatInr(null)).toBe('—');
    expect(formatInr('')).toBe('—');
    expect(formatInr('-0.00')).toBe('₹0.00');
    expect(isNegativeAmount('-0.001')).toBe(false);
  });

  it('absMoney drops the sign and fixes two places', () => {
    expect(absMoney('-12.5')).toBe('12.50');
  });
});
