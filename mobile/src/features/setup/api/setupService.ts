import { api } from '../../../api/client';

/**
 * Setting up a business: the web's `onboardingService.ts`, the same calls.
 * `POST /tenants` makes it (or resumes the caller's unfinished one, NEW-1),
 * and each later step is a `PATCH /tenants/current`; `onboarding_step: 4` is
 * what makes the server apply the kind's preset.
 */
type Wire = Readonly<Record<string, unknown>>;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

export const SETUP_PATHS = {
  TENANTS: '/tenants',
  CURRENT: '/tenants/current',
  RESUMABLE: '/tenants/resumable',
} as const;

export interface SetupTenant {
  readonly id: string;
  readonly name: string;
  readonly businessType: string;
  readonly stateCode: string;
  readonly city: string;
  readonly phone: string;
  readonly gstin: string;
  readonly onboardingStep: number;
}

const toTenant = (w: Wire): SetupTenant => {
  const address = (w.address ?? {}) as Wire;
  return {
    id: str(w.id),
    name: str(w.name),
    businessType: str(w.business_type),
    stateCode: str(w.state_code),
    city: str(address.city),
    phone: str(w.phone),
    gstin: str(w.gstin),
    onboardingStep: Number(w.onboarding_step) || 0,
  };
};

/** The unfinished business "Start another business" would continue, or null. */
export const getResumable = async (): Promise<SetupTenant | null> => {
  const { data } = await api.get(SETUP_PATHS.RESUMABLE);
  const row = (data.data as Wire | undefined)?.tenant as Wire | null | undefined;
  return row ? toTenant(row) : null;
};

/**
 * Step 2 the first time: make the business. The key is the CALLER's, reused
 * on a retry of the same press, so a lost answer replays rather than making a
 * second shop with the same name (EC-7).
 */
export const createBusiness = async (
  input: { name: string; businessType: string; stateCode: string; locale: string; app?: 'library' | 'lending'; sellsWholesale?: boolean; features?: Readonly<Record<string, boolean>> },
  idempotencyKey: string
): Promise<SetupTenant> => {
  // A Library or Ledger is a place of its own app (DEC-016): `apps` names it,
  // and the shop's kind is not asked, because it configures the Shop only.
  const payload = input.app
    ? { name: input.name, apps: [input.app], state_code: input.stateCode, locale: input.locale }
    : {
        name: input.name,
        business_type: input.businessType,
        state_code: input.stateCode,
        locale: input.locale,
        // The website's choice: "Wholesale of what?" and Other's switches.
        ...(input.sellsWholesale ? { sells_wholesale: true } : {}),
        ...(input.features ? { features: { ...input.features } } : {}),
      };
  const { data } = await api.post(
    SETUP_PATHS.TENANTS,
    payload,
    { headers: { 'Idempotency-Key': idempotencyKey } }
  );
  const body = data.data as Wire;
  return toTenant((body.tenant ?? body) as Wire);
};

/** Any later step: the fields it changed, and where the person got to. */
export const updateBusiness = async (body: Wire): Promise<SetupTenant> => {
  const { data } = await api.patch(SETUP_PATHS.CURRENT, body);
  return toTenant(data.data as Wire);
};
