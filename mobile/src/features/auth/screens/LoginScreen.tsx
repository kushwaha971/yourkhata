import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { yupResolver } from '@hookform/resolvers/yup';
import { Controller, useForm } from 'react-hook-form';

import type { ApiError } from '../../../api/client';
import {
  UbButton,
  UbField,
  UbOtpInput,
  UbScreen,
  UbStatusBanner,
  UbText,
} from '../../../design-system';
import { useCountdown } from '../../../hooks/useCountdown';
import { useKeyboardAwareScroll } from '../../../hooks/useKeyboardAwareScroll';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { radius, space, useColours } from '../../../theme';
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
 * Sign-in — the web's `/login` (`OtpSignInPageContent`), the one flow for
 * everybody, new or returning (DEC-013): a mobile number, then the six-digit
 * code sent on WhatsApp. Same headings, same words, same rules: the last
 * digit submits, a refused code empties the cells, resend waits for the
 * server's sixty seconds, and the screen never says "sign up".
 */
export function LoginScreen(): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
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
    // A 429 is drawn as the banner or moves the resend clock; it is not a snackbar.
    if (error.status !== 429)
      dispatch(snackbarShown({ message: genericAuthError(error, t, step) }));
  };

  const sendCode = mobileForm.handleSubmit(async ({ mobile }) => {
    const result = await dispatch(requestOtp({ mobile: toE164India(mobile) }));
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

  const verify = codeForm.handleSubmit(async ({ code }) => {
    const result = await dispatch(verifyOtp({ code }));
    if (!verifyOtp.rejected.match(result) || !result.payload) return;
    const message = codeErrorMessage(result.payload, t);
    if (message) {
      // A refused code empties the cells, so the next one is typed, not edited.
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

  const keyboard = useKeyboardAwareScroll();

  return (
    <UbScreen testID="screen-login">
      <ScrollView
        ref={keyboard.ref}
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: space[4] + keyboard.inset },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heading}>
          <UbText
            variant="heading"
            accessibilityRole="header"
            testID="login-title"
          >
            {otp ? t('auth.otp.codeTitle') : t('auth.otp.oneHeading')}
          </UbText>
          <UbText variant="body" tone="secondary">
            {otp
              ? t(viaWhatsApp ? 'auth.otp.metaCodePrompt' : 'auth.otp.sentTo', {
                  mobile: formatMobile(otp.mobile),
                  length: codeLength,
                })
              : t('auth.otp.metaPrompt')}
          </UbText>
        </View>

        <View
          style={[
            styles.panel,
            {
              backgroundColor: colours.surfaceCard,
              borderColor: colours.borderHairline,
            },
          ]}
        >
          {viaWhatsApp && (
            <UbText variant="bodySm" tone="secondary">
              {t('auth.otp.metaSafety')}
            </UbText>
          )}
          {locked && (
            <UbStatusBanner
              testID="login-throttled"
              tone="warning"
              title={t('auth.login.throttled', {
                minutes: Math.max(1, Math.ceil(throttledSeconds / 60)),
              })}
              description={t('auth.otp.throttledBody')}
            />
          )}

          {otp === null ? (
            <>
              <Controller
                control={mobileForm.control}
                name="mobile"
                render={({ field, fieldState }) => (
                  <UbField
                    testID="login-mobile"
                    label={t('auth.otp.mobileLabel')}
                    placeholder={t('auth.otp.mobilePlaceholder')}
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
              <UbButton
                testID="login-send"
                size="lg"
                fullWidth
                busy={busy === 'sending'}
                busyLabel={t('auth.otp.sending')}
                disabled={locked}
                onPress={() => void sendCode()}
              >
                {t('auth.otp.send')}
              </UbButton>
            </>
          ) : (
            <>
              <View style={styles.codeBlock}>
                <UbText variant="label" tone="secondary">
                  {codeLabel}
                </UbText>
                <Controller
                  control={codeForm.control}
                  name="code"
                  render={({ field, fieldState }) => (
                    <>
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
                          variant="caption"
                          tone="error"
                          testID="login-code-error"
                          accessibilityLiveRegion="polite"
                        >
                          {fieldState.error.message}
                        </UbText>
                      ) : null}
                    </>
                  )}
                />
              </View>
              <UbButton
                testID="login-verify"
                size="lg"
                fullWidth
                busy={busy === 'verifying'}
                busyLabel={t('auth.otp.verifying')}
                disabled={locked}
                onPress={() => void verify()}
              >
                {t('auth.otp.verify')}
              </UbButton>
              <View style={styles.row}>
                {resendSeconds > 0 ? (
                  <UbText
                    variant="bodySm"
                    tone="tertiary"
                    accessibilityLiveRegion="polite"
                    testID="login-resend-in"
                  >
                    {t('auth.otp.resendIn', {
                      time: clock(Math.min(resendSeconds, RESEND_SECONDS)),
                    })}
                  </UbText>
                ) : (
                  <UbButton
                    testID="login-resend"
                    variant="ghost"
                    size="sm"
                    busy={busy === 'sending'}
                    busyLabel={t('auth.otp.sending')}
                    disabled={locked}
                    onPress={() => void resend()}
                  >
                    {t('auth.otp.resend')}
                  </UbButton>
                )}
                <UbButton
                  testID="login-change-number"
                  variant="ghost"
                  size="sm"
                  disabled={busy === 'verifying'}
                  onPress={changeNumber}
                >
                  {t('auth.otp.changeNumber')}
                </UbButton>
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scroll: {
    flexGrow: 1,
    padding: space[4],
    paddingTop: space[10],
    gap: space[6],
  },
  heading: { gap: space[2] },
  panel: {
    gap: space[4],
    padding: space[5],
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  codeBlock: { gap: space[2] },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space[2],
  },
});
