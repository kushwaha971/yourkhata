import { useMemo } from 'react';

import * as Yup from 'yup';

import { useTranslation } from '../../../i18n/useTranslation';

/**
 * The sign-in schemas — the web's `useAuthSchemas` for the two OTP forms,
 * with the web's own messages. The app's mobile field is India's ten digits
 * behind a fixed `+91` (the country picker comes with the screen that needs it);
 * the rule is the web's `MOBILE_E164_IN`: ten digits starting 6–9.
 */
export interface OtpMobileFormValues {
  mobile: string;
}
export interface OtpCodeFormValues {
  code: string;
}

export const INDIAN_MOBILE = /^[6-9]\d{9}$/;

export const useAuthSchemas = () => {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      otpMobileSchema: Yup.object({
        mobile: Yup.string()
          .transform((value: unknown) => (typeof value === 'string' ? value.replace(/[\s-]/g, '') : value))
          .required(t('validation.mobile.required'))
          .matches(INDIAN_MOBILE, t('validation.mobile.format'))
          .defined(),
      }),
      otpCodeSchema: (length: number) =>
        Yup.object({
          code: Yup.string()
            .required(t('auth.otp.codeRequired', { length }))
            .matches(new RegExp(`^\\d{${length}}$`), t('auth.otp.codeFormat', { length }))
            .defined(),
        }),
    }),
    [t]
  );
};
