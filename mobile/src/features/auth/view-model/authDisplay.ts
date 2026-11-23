import type { ApiError } from '../../../api/client';
import type { TranslateFn } from '../../../i18n/useTranslation';

/** The server's resend gap; the countdown is capped so a 60-second timer never reads "1:01". */
export const RESEND_SECONDS = 60;

/** `95` → `1:35`, the way a phone's own resend timers read. */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** `+919876543210` → `+91 98765 43210`, as the web's `formatPhoneForDisplay` writes an Indian number. */
export const formatMobile = (e164: string): string => {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
};

/**
 * What a refused code says — the web's `useOtpSignIn.verify`: a wrong code
 * says how many tries remain; a code that can no longer work (expired, used
 * up, replaced) says to ask for a new one, because retyping it will not help.
 * `null` for an error the screen does not own (the snackbar's).
 */
export const codeErrorMessage = (error: ApiError, t: TranslateFn): string | null => {
  if (error.code !== 'otp_invalid') return null;
  const left = Number(error.details?.attempts_left) || 0;
  return error.details?.reason === 'incorrect' && left > 0 ? t('auth.otp.wrong', { count: left }) : t('auth.otp.dead');
};

/** The snackbar's line for an error no field owns. */
export const genericAuthError = (error: ApiError, t: TranslateFn, step: 'request' | 'verify'): string =>
  error.status === 0 ? t('common.network.offline') : t(step === 'request' ? 'auth.otp.requestError' : 'auth.otp.verifyError');
