/**
 * Hermes on Android ships `Intl` without `Locale` or `PluralRules`, so every message with
 * a `{count, plural, …}` — "Wrong code. 2 tries left.", the people count —
 * failed to format on a phone and printed its raw id. Jest runs on Node, which
 * has PluralRules, so only the device e2e could see it. Loaded first, from
 * `index.js`, with the two locales the app speaks and no others.
 */
// Locale first: the plural rules' locale matching constructs `Intl.Locale`.
import '@formatjs/intl-locale/polyfill-force';
import '@formatjs/intl-pluralrules/polyfill-force';
import '@formatjs/intl-pluralrules/locale-data/en';
import '@formatjs/intl-pluralrules/locale-data/hi';
