import type { SessionTenant } from '../../auth/types';

/**
 * The hub's grouping, as the web's chooser (`tenant-switcher/view-model/
 * tenantDisplay.ts`) draws it: businesses you own, businesses you work at,
 * invitations (listed, never switched to) and suspended businesses (shown
 * greyed with the reason). The app is the server's word for which "app" a
 * place is: Business (`shop`), Library, Lending; Money Book (`khata`) is the
 * person's own and sits under Personal instead.
 */
export type AppCode = 'shop' | 'library' | 'lending' | 'khata';

/** Apps the phone has screens for. A business whose app is not here opens on the website. */
export const APPS_ON_PHONE: ReadonlySet<string> = new Set(['khata', 'shop', 'lending', 'library']);

export interface BusinessGroups {
  readonly owned: readonly SessionTenant[];
  readonly working: readonly SessionTenant[];
  readonly invited: readonly SessionTenant[];
  readonly suspended: readonly SessionTenant[];
}

export const groupBusinesses = (tenants: readonly SessionTenant[]): BusinessGroups => {
  const invited = tenants.filter((t) => t.status === 'invited');
  const suspended = tenants.filter((t) => t.status !== 'invited' && t.tenantStatus === 'suspended');
  const active = tenants.filter((t) => t.status !== 'invited' && t.tenantStatus !== 'suspended');
  return {
    owned: active.filter((t) => t.role === 'owner'),
    working: active.filter((t) => t.role !== 'owner'),
    invited,
    suspended,
  };
};

/** The web's EC-5: a search box above eight businesses, and not before — over three it is furniture. */
export const SEARCH_ABOVE = 8;
export const needsSearch = (count: number): boolean => count > SEARCH_ABOVE;

/** Case- and space-insensitive, as a merchant types a shop's name. */
export const filterByName = (tenants: readonly SessionTenant[], query: string): readonly SessionTenant[] => {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ');
  return q ? tenants.filter((t) => t.name.toLowerCase().replace(/\s+/g, ' ').includes(q)) : tenants;
};

/**
 * Which app a business row names: the one its star was set in, else the first
 * it opens (the server lists them in the registry's order), else Business.
 */
export const appOf = (tenant: SessionTenant, apps: readonly string[] | undefined): string =>
  tenant.primaryApp || apps?.find((a) => a !== 'khata') || 'shop';

/** The web path each app's home is at, for the honest "opens on the website" screen. */
export const WEB_HOME: Readonly<Record<string, string>> = {
  shop: '/dashboard',
  library: '/library',
  lending: '/lending',
  khata: '/money-book',
};

/** Where an app opens on the phone, for the apps the phone has. */
export const PHONE_PLACE: Readonly<Record<string, 'moneybook' | 'business' | 'lending' | 'library'>> = { khata: 'moneybook', shop: 'business', lending: 'lending', library: 'library' };

/** The Apps list's order, as the website's Apps page: Business, Library, Ledger. Money book is apart. */
export const BUSINESS_APPS = ['shop', 'library', 'lending'] as const;
export type BusinessApp = (typeof BUSINESS_APPS)[number];

export interface AppPlace {
  readonly tenant: SessionTenant;
  readonly app: BusinessApp;
}

/**
 * The Apps list (owner, 12 Dec 2026: "not able to switch to library or
 * lending"): every place you can open, under the app it runs. A business that
 * runs several apps is listed under each of them, which is the whole point:
 * the phone used to open only one app per business. Invited and suspended
 * places are left out (they cannot be opened); until the apps are read, a
 * place shows under its own app.
 */
export const placesByApp = (
  tenants: readonly SessionTenant[],
  apps: Readonly<Record<string, readonly string[]>>
): Readonly<Record<BusinessApp, readonly AppPlace[]>> => {
  const open = tenants.filter((t) => t.status !== 'invited' && t.tenantStatus !== 'suspended');
  const out: Record<BusinessApp, AppPlace[]> = { shop: [], library: [], lending: [] };
  for (const tenant of open) {
    const runs = apps[tenant.id]?.length ? apps[tenant.id] : [appOf(tenant, undefined)];
    for (const app of BUSINESS_APPS) if (runs.includes(app)) out[app].push({ tenant, app });
  }
  return out;
};

/** Adding an app makes a new place, which only an owner of some business may do (the web's notOwner note). */
export const canAddApps = (tenants: readonly SessionTenant[]): boolean =>
  tenants.length === 0 || tenants.some((t) => t.role === 'owner');
