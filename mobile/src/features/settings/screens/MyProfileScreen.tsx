import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  UbChips,
  UbButton,
  UbField,
  UbOtpInput,
  UbScreen,
  UbText,
} from '../../../design-system';
import { toApiError } from '../../../api/client';
import { useTranslation } from '../../../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import { snackbarShown } from '../../../store/snackbarSlice';
import { useColours } from '../../../theme';
import { saveTheme, type ThemeMode } from '../../../theme/themeStore';
import { themeChanged } from '../../../store/appSlice';

const THEME_MODES: readonly ThemeMode[] = ['light', 'dark'];
import {
  confirmMobileChange,
  requestMobileChange,
  saveMyName,
} from '../../auth/api/authService';
import { refreshSession } from '../../auth/redux/authThunks';
import { formatMobile } from '../../auth/view-model/authDisplay';

const TEN = /^\d{0,10}$/;

/**
 * Your profile, dev's `/settings/me`: your name, the mobile you sign in
 * with, and changing it in dev's two steps — a WhatsApp code to the new
 * number, then the code — after which that number signs in and every
 * business and its data stay as they were.
 */
export function MyProfileScreen({
  onBack,
}: Readonly<{ onBack: () => void }>): React.JSX.Element {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const colours = useColours();
  const session = useAppSelector(s => s.auth.session);
  const theme = useAppSelector(s => s.app.theme);
  const [name, setName] = useState(session?.name ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [mobile, setMobile] = useState('');
  const [challenge, setChallenge] = useState<{
    challengeId: string;
    codeLength: number;
  } | null>(null);
  const [code, setCode] = useState('');
  const [mobileError, setMobileError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const saveName = async () => {
    if (!name.trim()) return setNameError(t('settings.me.nameRequired'));
    setSaving(true);
    try {
      await saveMyName(name);
      void dispatch(refreshSession());
      dispatch(snackbarShown({ message: t('settings.me.saved') }));
    } catch {
      dispatch(snackbarShown({ message: t('settings.me.saveError') }));
    } finally {
      setSaving(false);
    }
  };
  const sendCode = async () => {
    const e164 = `+91${mobile}`;
    if (mobile.length !== 10) return setMobileError(t('settings.me.newMobile'));
    if (e164 === session?.mobile)
      return setMobileError(t('settings.me.mobileSame'));
    setBusy(true);
    try {
      setChallenge(await requestMobileChange(e164));
      setCode('');
      setMobileError(null);
      setStep(2);
    } catch (thrown) {
      const e = toApiError(thrown);
      setMobileError(
        e.code === 'mobile_taken' || e.status === 409
          ? t('settings.me.mobileTaken')
          : e.status === 0
          ? t('common.network.offline')
          : e.message || t('settings.me.mobileSendError'),
      );
    } finally {
      setBusy(false);
    }
  };
  const confirm = async (value: string) => {
    if (!challenge) return;
    setBusy(true);
    try {
      await confirmMobileChange(challenge.challengeId, value);
      void dispatch(refreshSession());
      dispatch(snackbarShown({ message: t('settings.me.mobileChanged') }));
      setStep(0);
    } catch {
      setMobileError(t('settings.me.codeWrong'));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <UbScreen
      testID="screen-my-profile"
      kind="pushed"
      title={t('settings.me.title')}
      back={{
        label: t('app.common.back'),
        onPress: onBack,
        testID: 'me-back',
      }}
    >
      <ScrollView
        overScrollMode="never"
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">{t('settings.me.about')}</UbText>
          <UbField
            testID="me-name"
            label={t('settings.me.name')}
            placeholder={t('settings.me.namePlaceholder')}
            value={name}
            onChangeText={x => {
              setName(x);
              setNameError(null);
            }}
            error={nameError ?? undefined}
            maxLength={80}
            returnKeyType="done"
            onSubmitEditing={() => void saveName()}
          />
          <UbButton
            testID="me-save"
            fullWidth
            busy={saving}
            onPress={() => void saveName()}
          >
            {t('settings.me.save')}
          </UbButton>
        </View>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">{t('settings.me.mobile')}</UbText>
          <UbText testID="me-mobile" variant="rowTitle">
            {session?.mobile
              ? formatMobile(session.mobile)
              : t('settings.me.noMobile')}
          </UbText>
          {session?.mobile ? (
            <UbText variant="caption" tone="muted">
              {t('settings.me.mobileHint')}
            </UbText>
          ) : null}
          {step === 0 ? (
            <UbButton
              testID="me-change-mobile"
              variant="outline"
              fullWidth
              onPress={() => {
                setMobile('');
                setMobileError(null);
                setStep(1);
              }}
            >
              {t('settings.me.changeMobile')}
            </UbButton>
          ) : null}
          {step === 1 ? (
            <>
              <UbText variant="caption" tone="muted">
                {t('settings.me.step', { step: 1 })}
              </UbText>
              <UbField
                testID="me-new-mobile"
                label={t('settings.me.newMobile')}
                prefix="+91"
                value={mobile}
                onChangeText={x => {
                  if (!TEN.test(x)) return;
                  setMobile(x);
                  setMobileError(null);
                }}
                keyboardType="number-pad"
                error={mobileError ?? undefined}
                returnKeyType="done"
                onSubmitEditing={() => void sendCode()}
              />
              <UbText variant="caption" tone="muted">
                {t('settings.me.mobileAfter')}
              </UbText>
              <UbButton
                testID="me-send-code"
                fullWidth
                busy={busy}
                onPress={() => void sendCode()}
              >
                {t('settings.me.sendCode')}
              </UbButton>
            </>
          ) : null}
          {step === 2 && challenge ? (
            <>
              <UbText variant="caption" tone="muted">
                {t('settings.me.step', { step: 2 })}
              </UbText>
              <UbText variant="body">
                {t('settings.me.codeSentTo', {
                  mobile: formatMobile(`+91${mobile}`),
                })}
              </UbText>
              <UbOtpInput
                testID="me-code"
                length={challenge.codeLength}
                value={code}
                onChange={setCode}
                onComplete={v => void confirm(v)}
                label={t('settings.me.codeSentTo', {
                  mobile: formatMobile(`+91${mobile}`),
                })}
                invalid={!!mobileError}
                disabled={busy}
                autoFocus
              />
              {mobileError ? (
                <UbText variant="caption" tone="give">
                  {mobileError}
                </UbText>
              ) : null}
              <UbButton
                testID="me-other-number"
                variant="text"
                onPress={() => {
                  setStep(1);
                  setMobileError(null);
                }}
              >
                {t('settings.me.otherNumber')}
              </UbButton>
            </>
          ) : null}
        </View>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">{t('settings.me.look')}</UbText>
          <UbChips<ThemeMode>
            testID="me-look"
            selected={theme}
            onSelect={mode => {
              dispatch(themeChanged(mode));
              void saveTheme(mode);
            }}
            chips={THEME_MODES.map(mode => ({
              value: mode,
              label: t(`settings.me.look.${mode}`),
            }))}
          />
        </View>
      </ScrollView>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
});
