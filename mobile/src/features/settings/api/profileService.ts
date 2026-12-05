import { api } from '../../../api/client';

/** Dev's `businessProfileService.ts`: `/tenants/current` read and patched with the same body. */
type Wire = Readonly<Record<string, unknown>>;
const s = (v: unknown): string => (v == null ? '' : String(v));

export type GstType = 'regular' | 'composition' | 'unregistered';
export const GST_TYPES: readonly GstType[] = ['regular', 'composition', 'unregistered'];

export interface BusinessProfile {
  name: string;
  legalName: string;
  gstType: GstType;
  gstin: string;
  pan: string;
  stateCode: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  pincode: string;
  phone: string;
  email: string;
  accountName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
  branch: string;
  upiVpa: string;
  /** The server hid the account number and PAN for this role; they are never sent back. */
  bankMasked: boolean;
}

export const getProfile = async (signal?: AbortSignal): Promise<BusinessProfile> => {
  const { data } = await api.get('/tenants/current', { signal });
  const r = data.data as Wire;
  const a = (r.address ?? {}) as Wire;
  const b = (r.bank_details ?? {}) as Wire;
  return {
    name: s(r.name),
    legalName: s(r.legal_name),
    gstType: (r.gst_type as GstType) ?? 'unregistered',
    gstin: s(r.gstin),
    pan: s(r.pan),
    stateCode: s(r.state_code),
    addressLine1: s(a.line1),
    addressLine2: s(a.line2),
    city: s(a.city),
    pincode: s(a.pincode),
    phone: s(r.phone),
    email: s(r.email),
    accountName: s(b.account_name),
    accountNumber: s(b.account_number),
    ifsc: s(b.ifsc),
    bankName: s(b.bank_name),
    branch: s(b.branch),
    upiVpa: s(r.upi_vpa),
    bankMasked: Boolean(r.bank_details_masked),
  };
};

/** Dev's `toPatch`: blanks travel as null, GSTIN is cleared when not registered. */
export const saveProfile = async (p: BusinessProfile): Promise<void> => {
  const blank = (v: string) => (v.trim() ? v.trim() : null);
  await api.patch('/tenants/current', {
    name: p.name.trim(),
    legal_name: blank(p.legalName),
    gst_type: p.gstType,
    gstin: p.gstType === 'unregistered' ? null : blank(p.gstin),
    ...(p.bankMasked ? {} : { pan: blank(p.pan) }),
    state_code: p.stateCode,
    address: { line1: blank(p.addressLine1), line2: blank(p.addressLine2), city: blank(p.city), pincode: blank(p.pincode) },
    phone: blank(p.phone),
    email: blank(p.email),
    ...(p.bankMasked
      ? {}
      : { bank_details: { account_name: blank(p.accountName), account_number: blank(p.accountNumber), ifsc: blank(p.ifsc), bank_name: blank(p.bankName), branch: blank(p.branch) } }),
    upi_vpa: blank(p.upiVpa),
  });
};
