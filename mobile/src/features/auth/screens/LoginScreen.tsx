import { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { yupResolver } from '@hookform/resolvers/yup';
import { Controller, useForm } from 'react-hook-form';

import type { ApiError } from '../../../api/client';
import {
  UbButton,
  UbField,
  UbFormBody,
  UbFormTitle,
  UbLogo,
  UbOtpInput,
  UbScreen,
  UbStatusBanner,
  UbText,
} from '../../../design-system';
import { useCountdown } from '../../../hooks/useCountdown';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { otpCleared, selectAuth } from '../redux/authSlice';
import { requestOtp, toE164India, verifyOtp } from '../redux/authThunks';
import {
  useAuthSchemas,
  type OtpCodeFormValues,
  type OtpMobileFormValues,
} from '../validation/authSchemas';
import {
  clock,
  codeErrorMessage,
  formatMobile,
  genericAuthError,
  RESEND_SECONDS,
} from '../view-model/authDisplay';

/**
 * Sign-in, as the design canvas draws it (Sign in and setup, screens 1–4):
 * a 28 pt title and one line under it, the field, the "never share" note,
 * and the main button pinned at the bottom above the keyboard. The code step
 * has a back arrow (which changes the number), six boxes, the error under
 * them, then Verify and the resend countdown.
 *
 * One flow for everybody, new or returning (DEC-013): nothing here says
 * "sign up". The last digit submits, a refused code empties the boxes, and
 * resend waits for the server's sixty seconds.
 */
export function LoginScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const schemas = useAuthSchemas();
  const { otp, busy, throttledUntil } = useAppSelector(selectAuth);
  const resendSeconds = useCountdown(otp?.resendAt ?? null);
  const throttledSeconds = useCountdown(throttledUntil);
  const locked = throttledSeconds > 0;

  const codeLength = otp?.codeLength ?? 6;
  const viaWhatsApp = otp ? otp.channel === 'whatsapp' : true;

  const mobileForm = useForm<OtpMobileFormValues>({
    resolver: yupResolver(schemas.otpMobileSchema),
    mode: 'onTouched',
    defaultValues: { mobile: '' },
  });
  const codeSchema = useMemo(
    () => schemas.otpCodeSchema(codeLength),
    [schemas, codeLength],
  );
  const codeForm = useForm<OtpCodeFormValues>({
    resolver: yupResolver(codeSchema),
    mode: 'onSubmit',
    defaultValues: { code: '' },
  });
  const codeLabel = t('auth.otp.codeLabel', { length: codeLength });

  const snack = (error: ApiError, step: 'request' | 'verify'): void => {
    // A 429 is drawn as the note or moves the resend clock; it is not a snackbar.
    if (error.status !== 429)
      dispatch(snackbarShown({ message: genericAuthError(error, t, step) }));
  };

  // The busy state only reaches the button on the next render; a double tap
  // lands before that and sent two codes (edge case E3, on the emulator). A
  // ref changes at once.
  const sending = useRef(false);
  const sendCode = mobileForm.handleSubmit(async ({ mobile }) => {
    if (sending.current) return;
    sending.current = true;
    const result = await dispatch(
      requestOtp({ mobile: toE164India(mobile) }),
    ).finally(() => {
      sending.current = false;
    });
    if (!requestOtp.rejected.match(result) || !result.payload) return;
    const error = result.payload;
    if (error.code === 'validation_error') {
      const fieldMessage = (error.details?.mobile as string[] | undefined)?.[0];
      mobileForm.setError('mobile', {
        type: 'server',
        message: fieldMessage ?? t('validation.mobile.format'),
      });
    } else snack(error, 'request');
  });

  const verifying = useRef(false);
  const verify = codeForm.handleSubmit(async ({ code }) => {
    if (verifying.current) return;
    verifying.current = true;
    const result = await dispatch(verifyOtp({ code })).finally(() => {
      verifying.current = false;
    });
    if (!verifyOtp.rejected.match(result) || !result.payload) return;
    const message = codeErrorMessage(result.payload, t);
    if (message) {
      // A refused code empties the boxes, so the next one is typed, not edited.
      codeForm.setValue('code', '');
      codeForm.setError('code', { type: 'server', message });
    } else snack(result.payload, 'verify');
  });

  const resend = async (): Promise<void> => {
    if (!otp) return;
    codeForm.reset({ code: '' });
    const result = await dispatch(requestOtp({ mobile: otp.mobile }));
    if (requestOtp.rejected.match(result) && result.payload)
      snack(result.payload, 'request');
  };

  const changeNumber = (): void => {
    codeForm.reset({ code: '' });
    dispatch(otpCleared());
  };

  const throttledNote = locked ? (
    <UbStatusBanner
      testID="login-throttled"
      tone="warn"
      title={t('auth.login.throttled', {
        minutes: Math.max(1, Math.ceil(throttledSeconds / 60)),
      })}
      description={t('auth.otp.throttledBody')}
    />
  ) : null;

  return (
    <UbScreen
      testID="screen-login"
      kind="form"
      back={
        otp
          ? {
              label: t('app.login.back'),
              onPress: changeNumber,
              testID: 'login-change-number',
            }
          : undefined
      }
    >
      <UbFormBody
        below={
          otp === null ? (
            <UbStatusBanner tone="muted" description={t('app.login.safety')} />
          ) : undefined
        }
        footer={
          <>
            {otp === null ? (
              <UbButton
                testID="login-send"
                fullWidth
                busy={busy === 'sending'}
                busyLabel={t('auth.otp.sending')}
                disabled={locked}
                onPress={() => void sendCode()}
              >
                {t('auth.otp.send')}
              </UbButton>
            ) : (
              <>
                <UbButton
                  testID="login-verify"
                  fullWidth
                  busy={busy === 'verifying'}
                  busyLabel={t('auth.otp.verifying')}
                  disabled={locked}
                  onPress={() => void verify()}
                >
                  {t('auth.otp.verify')}
                </UbButton>
                {resendSeconds > 0 ? (
                  <View style={styles.resendIn}>
                    <UbText
                      variant="textButton"
                      tone="muted"
                      accessibilityLiveRegion="polite"
                      testID="login-resend-in"
                    >
                      {t('auth.otp.resendIn', {
                        time: clock(Math.min(resendSeconds, RESEND_SECONDS)),
                      })}
                    </UbText>
                  </View>
                ) : (
                  <UbButton
                    testID="login-resend"
                    variant="text"
                    busy={busy === 'sending'}
                    busyLabel={t('auth.otp.sending')}
                    disabled={locked}
                    onPress={() => void resend()}
                  >
                    {t('auth.otp.resend')}
                  </UbButton>
                )}
              </>
            )}
          </>
        }
      >
        {otp ? null : <View style={styles.logo}><UbLogo testID="login-logo" /></View>}
        <UbFormTitle
          testID="login-title"
          first={!otp}
          title={otp ? t('auth.otp.codeTitle') : t('auth.otp.oneHeading')}
          sub={
            otp
              ? t(viaWhatsApp ? 'app.login.codeSub' : 'app.login.codeSubSms', {
                  mobile: formatMobile(otp.mobile),
                })
              : t('app.login.sub')
          }
        />
        {throttledNote}
        {otp === null ? (
          <>
            <Controller
              control={mobileForm.control}
              name="mobile"
              render={({ field, fieldState }) => (
                <UbField
                  testID="login-mobile"
                  label={t('auth.otp.mobileLabel')}
                  placeholder={t('app.login.mobilePlaceholder')}
                  prefix="+91"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={fieldState.error?.message}
                  keyboardType="phone-pad"
                  autoComplete="tel-national"
                  textContentType="telephoneNumber"
                  maxLength={12}
                  returnKeyType="done"
                  onSubmitEditing={() => void sendCode()}
                  editable={!locked}
                />
              )}
            />
          </>
        ) : (
          <Controller
            control={codeForm.control}
            name="code"
            render={({ field, fieldState }) => (
              <View style={styles.code}>
                <UbOtpInput
                  testID="login-code"
                  length={codeLength}
                  value={field.value}
                  onChange={field.onChange}
                  // The last digit is the submit: autofill fills them all at once.
                  onComplete={() => void verify()}
                  label={codeLabel}
                  invalid={!!fieldState.error}
                  disabled={busy === 'verifying' || locked}
                  autoFocus
                />
                {fieldState.error ? (
                  <UbText
                    variant="fieldLabel"
                    tone="give"
                    testID="login-code-error"
                    accessibilityLiveRegion="polite"
                  >
                    {fieldState.error.message}
                  </UbText>
                ) : null}
              </View>
            )}
          />
        )}
      </UbFormBody>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  code: { gap: 8, paddingTop: 8 },
  // The brand on the first screen anyone sees, above the title (owner, 11 Dec).
  logo: { paddingTop: 24, paddingBottom: 4 },
  resendIn: { height: 44, alignItems: 'center', justifyContent: 'center' },
});
