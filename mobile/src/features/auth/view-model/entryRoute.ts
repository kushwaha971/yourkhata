import type { Landing, SessionTenant } from '../types';

/**
 * Where a person lands after signing in — the web's `entryRoute`
 * (`frontend/src/modules/DigiKhaato/features/auth/view-model/landing.ts`),
 * the same rule in the same order (owner, 18 Nov 2026): the business they
 * starred, otherwise Money Book. A password change, an operator and an
 * invitation keep their own destinations.
 *
 * The app answers with a DESTINATION, not a URL. `moneybook` is a screen the
 * app has; `web` carries the path the web would open, for the destinations
 * this first version of the app does not have yet, so the screen can say
 * honestly where that person is going rather than dropping them somewhere else.
 */
export type EntryDestination =
  /** `tab`: open on one of its tabs (an alert that names its Reminders). */
  | { readonly screen: 'moneybook'; readonly tab?: 'reminders' }
  /** The Apps hub — "Your businesses", the web's chooser at `/switch`. */
  | { readonly screen: 'hub' }
  /** More › Apps: every app with its places; Back returns to `from`. */
  | { readonly screen: 'apps'; readonly from?: 'moneybook' | 'business' | 'library' | 'lending' }
  /** The Business app, opening on its Home — the web's `/dashboard`. */
  | { readonly screen: 'business' }
  /** The Lending app (dev's /lending). */
  | { readonly screen: 'lending' }
  /** The Library app (dev's /library). */
  | { readonly screen: 'library' }
  /** Setting up a business, four steps — the web's `/onboarding/step/N`. */
  | { readonly screen: 'setup'; /** Add this app as a new place (the Apps list's "Add library"); none = a new Business. */ readonly app?: 'library' | 'lending' }
  | { readonly screen: 'web'; readonly path: string };

/** The web's `ROUTES` this rule can produce (`frontend/src/routes.ts`). */
export const WEB_PATHS = {
  KHATA: '/money-book',
  DASHBOARD: '/dashboard',
  SET_PASSWORD: '/set-password',
  CHOOSER: '/switch',
  ADMIN: '/admin/tenants',
  /** `onboardingStepPath`: steps 1–4, clamped. */
  onboarding: (step: number) => `/onboarding/step/${Math.min(4, Math.max(1, Math.trunc(step)))}`,
} as const;

const landingPath = (landing: Landing | null): string => {
  switch (landing?.kind) {
    case 'set_password':
      return WEB_PATHS.SET_PASSWORD;
    case 'choose_business':
    case 'invitation':
      return WEB_PATHS.CHOOSER;
    case 'admin':
      return WEB_PATHS.ADMIN;
    case 'no_business':
      return WEB_PATHS.onboarding(1);
    case 'business_setup':
      return WEB_PATHS.onboarding(landing.step);
    case 'app':
      return landing.path ?? WEB_PATHS.DASHBOARD;
    default:
      return WEB_PATHS.DASHBOARD;
  }
};

const toDestination = (path: string): EntryDestination => {
  if (path === WEB_PATHS.KHATA || path.startsWith(`${WEB_PATHS.KHATA}/`)) return { screen: 'moneybook' };
  if (path === WEB_PATHS.CHOOSER) return { screen: 'hub' };
  if (path === WEB_PATHS.DASHBOARD) return { screen: 'business' };
  if (path === '/lending' || path.startsWith('/lending/')) return { screen: 'lending' };
  if (path === '/library' || path.startsWith('/library/')) return { screen: 'library' };
  if (path.startsWith('/onboarding/')) return { screen: 'setup' };
  return { screen: 'web', path };
};

export const entryDestination = (
  landing: Landing | null,
  tenants: readonly Pick<SessionTenant, 'isDefault' | 'primaryApp' | 'status'>[]
): EntryDestination => {
  const keeps =
    landing?.kind === 'set_password' || landing?.kind === 'admin' || landing?.kind === 'invitation';
  if (keeps) return toDestination(landingPath(landing));
  // A star is a default WITH the app it was set in, as the server counts it.
  const starred = tenants.some((t) => t.isDefault && !!t.primaryApp && (t.status || 'active') === 'active');
  return starred ? toDestination(landingPath(landing)) : { screen: 'moneybook' };
};
