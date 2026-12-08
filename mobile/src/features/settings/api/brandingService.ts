import { api } from '../../../api/client';
import { API_BASE_URL } from '../../../config/env';

/**
 * Dev's `brandingService.ts`: `/tenants/current/branding` read, and saved as
 * a multipart PUT carrying only what changed (or `reset=<key>` to fall back
 * to the partner's or the product's value). A key the partner locked is
 * never sent.
 */
export type BrandingSource = 'tenant' | 'partner' | 'default';
export type BrandingKey = 'primary_hex' | 'secondary_hex' | 'app_name' | 'doc_header' | 'doc_footer' | 'logo';
export interface Branding {
  readonly primaryHex: string;
  readonly appName: string;
  readonly docHeader: string;
  readonly docFooter: string;
  readonly logoUrl: string | null;
  /** PLT-07: the signature printed on bills, uploaded from Profile. */
  readonly signatureUrl: string | null;
  readonly legalFooter: string;
  readonly partnerName: string;
  readonly sources: Readonly<Record<BrandingKey, BrandingSource>>;
  readonly lockedKeys: readonly BrandingKey[];
}
export interface BrandingChanges {
  /** ADR-065: a photo from the phone's picker, sent as the multipart `logo` part. */
  readonly logo?: { uri: string; name: string; type: string };
  readonly removeLogo?: boolean;
  readonly signature?: { uri: string; name: string; type: string };
  readonly removeSignature?: boolean;
  readonly primaryHex?: string;
  readonly appName?: string;
  readonly docHeader?: string;
  readonly docFooter?: string;
  readonly reset?: readonly BrandingKey[];
}

const SOURCES: readonly string[] = ['tenant', 'partner', 'default'];
const LOCKABLE: readonly string[] = ['primary_hex', 'secondary_hex', 'app_name', 'doc_footer', 'logo'];
const source = (raw: unknown): BrandingSource => (SOURCES.includes(String(raw)) ? (raw as BrandingSource) : 'default');
const absolute = (p: string): string => (/^https?:\/\//.test(p) ? p : `${API_BASE_URL.replace(/\/api\/v1$/, '')}${p}`);

type Raw = Record<string, unknown> & { sources?: Record<string, string>; locked_keys?: string[] };
export const toBranding = (d: Raw): Branding => ({
  primaryHex: String(d.primary_hex ?? '#0E7C86'),
  appName: String(d.app_name ?? ''),
  docHeader: String(d.doc_header ?? ''),
  docFooter: String(d.doc_footer ?? ''),
  logoUrl: d.logo_url ? absolute(String(d.logo_url)) : null,
  signatureUrl: d.signature_url ? absolute(String(d.signature_url)) : null,
  legalFooter: String(d.legal_footer ?? ''),
  partnerName: String(d.partner_name ?? ''),
  sources: {
    primary_hex: source(d.sources?.primary_hex),
    secondary_hex: source(d.sources?.secondary_hex),
    app_name: source(d.sources?.app_name),
    doc_header: source(d.sources?.doc_header),
    doc_footer: source(d.sources?.doc_footer),
    logo: source(d.sources?.logo_attachment_id),
  },
  lockedKeys: (d.locked_keys ?? []).filter((k): k is BrandingKey => LOCKABLE.includes(k)),
});

export const getBranding = async (signal?: AbortSignal): Promise<Branding> =>
  toBranding((await api.get('/tenants/current/branding', { signal })).data.data);

const FIELD = { primaryHex: 'primary_hex', appName: 'app_name', docHeader: 'doc_header', docFooter: 'doc_footer' } as const;
export const toFormData = (changes: BrandingChanges): FormData => {
  const body = new FormData();
  (Object.keys(FIELD) as (keyof typeof FIELD)[]).forEach((k) => {
    const v = changes[k];
    if (v !== undefined) body.append(FIELD[k], v);
  });
  if (changes.logo) body.append('logo', changes.logo as unknown as Blob);
  if (changes.removeLogo) body.append('remove_logo', 'true');
  if (changes.signature) body.append('signature', changes.signature as unknown as Blob);
  if (changes.removeSignature) body.append('remove_signature', 'true');
  if (changes.reset?.length) body.append('reset', changes.reset.join(','));
  return body;
};

export const saveBranding = async (changes: BrandingChanges): Promise<Branding> =>
  toBranding((await api.put('/tenants/current/branding', toFormData(changes), { headers: { 'Content-Type': 'multipart/form-data' } })).data.data);

/** Dev's swatches: the product's teal first. */
export const BRAND_SWATCHES: readonly string[] = ['#0E7C86', '#1D4ED8', '#0F766E', '#7C3AED', '#9D174D', '#B45309', '#334155', '#0E7490'];
export const APP_NAME_MAX = 30;
export const DOC_HEADER_MAX = 120;
export const DOC_FOOTER_MAX = 300;
export const TERMS_MAX = 1000;
