import { useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Pressable, ScrollView, StatusBar, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { yupResolver } from '@hookform/resolvers/yup';
import { Controller, useForm } from 'react-hook-form';

import type { ApiError } from '../../../api/client';
import {
  UbButton,
  UbField,
  UbGradient,
  UbLogo,
  UbOtpInput,
  UbStatusBanner,
  UbText,
} from '../../../design-system';
import { useCountdown } from '../../../hooks/useCountdown';
import { useKeyboardAwareScroll } from '../../../hooks/useKeyboardAwareScroll';
import { useColours } from '../../../theme';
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
  const { otp, busy, throttledUntil, sendWait } = useAppSelector(selectAuth);
  const resendSeconds = useCountdown(otp?.resendAt ?? null);
  const throttledSeconds = useCountdown(throttledUntil);
  const locked = throttledSeconds > 0;
  const waitSeconds = useCountdown(sendWait?.until ?? null);
  const waiting = !otp && waitSeconds > 0;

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
  const colours = useColours();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const keyboard = useKeyboardAwareScroll();
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardUp(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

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
    } else if (error.code !== 'provider_error' && error.status !== 429) snack(error, 'request');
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

  // Option A of the sign-in designs (owner, 11 Dec): a teal header with the
  // logo and a greeting, and the form on a white sheet over it. The greeting
  // folds away while the keyboard is up, so a small phone keeps the field and
  // the button in view.
  // "Didn't receive the code? Resend code" under Verify; the server's sixty
  // seconds show as a countdown in the link's place.
  const resendRow = (
    <View style={styles.resendRow}>
        <UbText variant="body" tone="muted">{t('app.login.didntGet')}</UbText>
        {resendSeconds > 0 ? (
          <UbText variant="textButton" tone="muted" accessibilityLiveRegion="polite" testID="login-resend-in">
            {t('auth.otp.resendIn', { time: clock(Math.min(resendSeconds, RESEND_SECONDS)) })}
          </UbText>
        ) : (
          <Pressable testID="login-resend" accessibilityRole="button" disabled={locked || busy === 'sending'} onPress={() => void resend()} hitSlop={10} style={styles.linkHit}>
            <UbText variant="textButton" tone="teal">{busy === 'sending' ? t('auth.otp.sending') : t('auth.otp.resend')}</UbText>
          </Pressable>
        )}
      </View>
  );

  const header = (
    <View style={[styles.header, { paddingTop: insets.top + (keyboardUp ? 12 : 40) }]}>
      <UbGradient base={SIGN_IN_TEAL} />
      <View style={styles.logoRow}>
        <UbLogo testID="login-logo" onBrand size={keyboardUp ? 36 : 48} />
      </View>
      {keyboardUp ? null : (
        <UbText variant="largeTitle" tone="white" accessibilityRole="header" style={styles.hello}>
          {otp ? t(viaWhatsApp ? 'app.login.checkWhatsApp' : 'app.login.checkSms') : `${t('app.login.hello')}\n${t('app.login.tagline')}`}
        </UbText>
      )}
      {/* Option A1 (owner, 11 Dec): the header ends in a wave, not a straight edge. */}
      <Svg style={styles.wave} width={screenWidth + 4} height={44} viewBox="0 0 390 44" preserveAspectRatio="none" pointerEvents="none">
        <Path d="M0 22 C 70 0, 140 0, 200 20 S 330 44, 390 14 L 390 44 L 0 44 Z" fill={colours.surface} />
      </Svg>
    </View>
  );

  return (
    <View testID="screen-login" style={[styles.fill, { backgroundColor: SIGN_IN_TEAL }]}>
      <StatusBar barStyle="light-content" />
      {header}
      <View style={[styles.sheet, { backgroundColor: colours.surface }]}>
        <ScrollView ref={keyboard.ref} contentContainerStyle={[styles.body, { paddingBottom: keyboard.inset + 24 }]} keyboardShouldPersistTaps="handled">
          <View style={styles.titles}>
            <UbText testID="login-title" variant="screenTitle">
              {otp ? t('app.login.codeTitle', { length: codeLength }) : t('app.login.signInTitle')}
            </UbText>
            <UbText variant="body" tone="muted">
              {otp ? t(viaWhatsApp ? 'app.login.codeSub' : 'app.login.codeSubSms', { mobile: formatMobile(otp.mobile) }) : t('app.login.signInSub')}
            </UbText>
            {otp ? (
              <Pressable testID="login-change-number" accessibilityRole="button" onPress={changeNumber} hitSlop={10} style={styles.linkHit}>
                <UbText variant="textButton" tone="teal">{t('app.login.back')}</UbText>
              </Pressable>
            ) : null}
          </View>
          {throttledNote}
          {otp === null ? (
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
                    <UbText variant="fieldLabel" tone="give" testID="login-code-error" accessibilityLiveRegion="polite">
                      {fieldState.error.message}
                    </UbText>
                  ) : null}
                </View>
              )}
            />
          )}
          {otp === null ? (
            <>
              {waiting ? (
                <UbStatusBanner
                  testID="login-send-wait"
                  tone={sendWait?.reason === 'notSent' ? 'warn' : 'muted'}
                  description={t(sendWait?.reason === 'notSent' ? 'app.login.notSent' : 'app.login.waitNext')}
                />
              ) : null}
              <UbButton testID="login-send" fullWidth busy={busy === 'sending'} busyLabel={t('auth.otp.sending')} disabled={locked || waiting} onPress={() => void sendCode()}>
                {waiting ? t('app.login.sendAgainIn', { time: clock(Math.min(waitSeconds, RESEND_SECONDS)) }) : t('auth.otp.send')}
              </UbButton>
              <UbStatusBanner tone="muted" description={t('app.login.safety')} />
            </>
          ) : (
            <>
              <UbButton testID="login-verify" fullWidth busy={busy === 'verifying'} busyLabel={t('auth.otp.verifying')} disabled={locked} onPress={() => void verify()}>
                {t('auth.otp.verify')}
              </UbButton>
              {resendRow}
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

/** The product's own teal: the sign-in is ours, never a business's colour. */
const SIGN_IN_TEAL = '#0E7C86';

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { paddingHorizontal: 24, paddingBottom: 56, gap: 18, overflow: 'hidden' },
  wave: { position: 'absolute', left: -2, bottom: -1 },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hello: { lineHeight: 36 },
  sheet: { flex: 1, paddingTop: 4 },
  body: { paddingHorizontal: 16, paddingTop: 8, gap: 16 },
  titles: { gap: 6, paddingTop: 12 },
  linkHit: { alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' },
  code: { gap: 12, paddingTop: 8 },
  resendRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 6 },
});
