/**
 * The session as the app holds it — the web's `AuthResult` and `Landing`
 * (`frontend/src/types/landing.types.ts`), trimmed to what the app reads.
 */
export type Landing =
  | { readonly kind: 'set_password' }
  | { readonly kind: 'choose_business' }
  | { readonly kind: 'invitation' }
  | { readonly kind: 'admin' }
  | { readonly kind: 'no_business' }
  | { readonly kind: 'business_setup'; readonly tenantId: string; readonly step: number }
  | { readonly kind: 'app'; readonly tenantId: string; readonly app?: string; readonly path?: string };

export interface SessionTenant {
  readonly id: string;
  readonly membershipId: string;
  readonly name: string;
  /** The role's code: `owner`, `manager`, `cashier`… */
  readonly role: string;
  readonly isDefault: boolean;
  readonly primaryApp: string;
  /** The MEMBERSHIP's status: `active`, `invited`. */
  readonly status: string;
  /** The BUSINESS's status: `active`, `suspended`. */
  readonly tenantStatus: string;
}

export interface Session {
  readonly userId: string;
  readonly name: string;
  readonly mobile: string | null;
  readonly locale: 'en' | 'hi';
  readonly isNew: boolean;
  readonly activeTenantId: string | null;
  readonly tenants: SessionTenant[];
  readonly landing: Landing | null;
  /**
   * B2 / BP-22 — the active business's own words per language and the
   * features that are on (`active_tenant.words`, `.features`). Screens never
   * read the kind of business; they read these, as the web does.
   */
  /**
   * What this person may do in the active business (`/auth/me` `permissions`,
   * `active_tenant.enabled_modules`), as the website's `usePermissions` reads
   * them. `null` when the server sent no list: the screen then shows the
   * action and the server, which enforces every request, decides.
   */
  readonly permissions?: string[] | null;
  readonly modules?: string[] | null;
  /**
   * WLB-01: the active business's own colour, when it chose one (the server's
   * `active_tenant.branding`, source not 'default'); null keeps the product's teal.
   */
  readonly brandHex?: string | null;
  readonly business: { readonly words: Readonly<Record<string, Readonly<Record<string, string>>>>; readonly features: string[]; readonly messages?: Readonly<Record<string, Readonly<Record<string, string>>>> } | null;
}

export interface OtpChallenge {
  readonly challengeId: string;
  readonly mobile: string;
  readonly codeLength: number;
  readonly channel: 'whatsapp' | 'sms';
  /** Epoch ms when "Resend code" unlocks — the SERVER's sixty seconds. */
  readonly resendAt: number;
}
