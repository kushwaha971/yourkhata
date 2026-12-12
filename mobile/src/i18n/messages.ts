/**
 * The app's words are the WEB's words: the live web's own locale JSON, taken
 * byte for byte from `dev` into `vendor/web` by `npm run sync:web` (never
 * edited here), so no screen in the app can say a figure differently from the
 * same screen in a browser. `npm run sync:check` says when dev has moved on.
 *
 * Only the catalogues the app's screens use are imported, so the bundle does
 * not carry the Shop's words to render a Money Book.
 */
import shellEn from '../../vendor/web/locales/en.json';
import shellHi from '../../vendor/web/locales/hi.json';
import authEn from '../../vendor/web/locales/catalogues/auth.en.json';
import authHi from '../../vendor/web/locales/catalogues/auth.hi.json';
import moneybookEn from '../../vendor/web/locales/catalogues/moneybook.en.json';
import moneybookHi from '../../vendor/web/locales/catalogues/moneybook.hi.json';
import validationEn from '../../vendor/web/locales/catalogues/validation.en.json';
import validationHi from '../../vendor/web/locales/catalogues/validation.hi.json';
import partiesEn from '../../vendor/web/locales/catalogues/parties.en.json';
import partiesHi from '../../vendor/web/locales/catalogues/parties.hi.json';
import partyBooksEn from '../../vendor/web/locales/catalogues/partyBooks.en.json';
import partyBooksHi from '../../vendor/web/locales/catalogues/partyBooks.hi.json';
import salesEn from '../../vendor/web/locales/catalogues/sales.en.json';
import salesHi from '../../vendor/web/locales/catalogues/sales.hi.json';
import settleEn from '../../vendor/web/locales/catalogues/shopSettlement.en.json';
import settleHi from '../../vendor/web/locales/catalogues/shopSettlement.hi.json';
import exportsEn from '../../vendor/web/locales/catalogues/exports.en.json';
import exportsHi from '../../vendor/web/locales/catalogues/exports.hi.json';
import inventoryEn from '../../vendor/web/locales/catalogues/inventory.en.json';
import inventoryHi from '../../vendor/web/locales/catalogues/inventory.hi.json';
import importsEn from '../../vendor/web/locales/catalogues/imports.en.json';
import importsHi from '../../vendor/web/locales/catalogues/imports.hi.json';
import itemsEn from '../../vendor/web/locales/catalogues/items.en.json';
import itemsHi from '../../vendor/web/locales/catalogues/items.hi.json';
import calendarEn from '../../vendor/web/locales/catalogues/calendar.en.json';
import calendarHi from '../../vendor/web/locales/catalogues/calendar.hi.json';
import tenantEn from '../../vendor/web/locales/catalogues/tenant.en.json';
import tenantHi from '../../vendor/web/locales/catalogues/tenant.hi.json';
import onboardingEn from '../../vendor/web/locales/catalogues/onboarding.en.json';
import onboardingHi from '../../vendor/web/locales/catalogues/onboarding.hi.json';

// The few words only the app says (a screen the web has no need of). Same tone, both languages.
import appEn from './app/en.json';
import appHi from './app/hi.json';

export type Locale = 'en' | 'hi';
export type Messages = Readonly<Record<string, string>>;

const en: Messages = { ...shellEn, ...authEn, ...moneybookEn, ...validationEn, ...partiesEn, ...partyBooksEn, ...salesEn, ...settleEn, ...exportsEn, ...inventoryEn, ...importsEn, ...itemsEn, ...calendarEn, ...tenantEn, ...onboardingEn, ...appEn };

/** Hindi falls back to English per key, as the web's catalogue registry does. */
const hi: Messages = { ...en, ...shellHi, ...authHi, ...moneybookHi, ...validationHi, ...partiesHi, ...partyBooksHi, ...salesHi, ...settleHi, ...exportsHi, ...inventoryHi, ...importsHi, ...itemsHi, ...calendarHi, ...tenantHi, ...onboardingHi, ...appHi };

export const MESSAGES: Readonly<Record<Locale, Messages>> = { en, hi };
