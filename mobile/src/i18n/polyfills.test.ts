/** Guards the Hermes gap: plurals must resolve with the polyfill alone, for both locales. */
import './polyfills';

it('Intl.Locale exists for the plural rules to match against', () => {
  expect(new Intl.Locale('hi-IN').language).toBe('hi');
});

it('plural rules answer for en and hi without the host engine', () => {
  expect(new Intl.PluralRules('en-IN').select(1)).toBe('one');
  expect(new Intl.PluralRules('en-IN').select(2)).toBe('other');
  expect(new Intl.PluralRules('hi-IN').select(1)).toBe('one');
  expect(new Intl.PluralRules('hi-IN').select(5)).toBe('other');
});
