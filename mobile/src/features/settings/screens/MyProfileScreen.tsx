import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import {
  UbActionSheet,
  UbChips,
  UbButton,
  UbListRow,
  UbSelectField,
  UbSheetOption,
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
import { localeChanged, themeChanged } from '../../../store/appSlice';

const THEME_MODES: readonly ThemeMode[] = ['light', 'dark'];
import {
  appsPerBusiness,
  confirmMobileChange,
  requestMobileChange,
  saveMyLocale,
  saveMyName,
  setDefaultMembership,
} from '../../auth/api/authService';
import { refreshSession, signOut } from '../../auth/redux/authThunks';
import { DevicesScreen } from './DevicesScreen';
import { formatMobile } from '../../auth/view-model/authDisplay';

const TEN = /^\d{0,10}$/;

/**
 * Your profile, dev's `/settings/me`: your name, the mobile you sign in
 * with, and changing it in dev's two steps — a WhatsApp code to the new
 * number, then the code — after which that number signs in and every
 * business and its data stay as they were. Then, as the website's page:
 * App for you — language, look and which business and app open after sign-in
 * (from every app in every business you belong to); your businesses with your
 * role in each; Signed-in devices; Sign out.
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
  const locale = useAppSelector(s => s.app.locale);
  const [picking, setPicking] = useState(false);
  const [devices, setDevices] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [settingPrimary, setSettingPrimary] = useState(false);
  const usable = useMemo(
    () => (session?.tenants ?? []).filter(row => (row.status || 'active') === 'active'),
    [session?.tenants],
  );
  const [appsOf, setAppsOf] = useState<Readonly<Record<string, readonly string[]>>>({});
  useEffect(() => {
    const c = new AbortController();
    appsPerBusiness(c.signal).then(setAppsOf, () => undefined);
    return () => c.abort();
  }, [usable]);
  const places = usable.flatMap(row =>
    (appsOf[row.id] ?? (row.primaryApp ? [row.primaryApp] : [])).map(app => ({
      value: `${row.id}|${app}`,
      label: `${t(`app.name.${app}`)} · ${row.name}`,
    })),
  );
  const opens = usable.find(row => row.isDefault) ?? null;
  const opensValue = opens?.primaryApp ? `${opens.id}|${opens.primaryApp}` : null;
  const onOpens = async (next: string) => {
    setPicking(false);
    const [tenantId, app] = next.split('|');
    const row = usable.find(r => r.id === tenantId);
    if (!row?.membershipId || !app || next === opensValue) return;
    setSettingPrimary(true);
    try {
      await setDefaultMembership(row.membershipId, app);
      void dispatch(refreshSession());
      dispatch(snackbarShown({ message: t('tenant.apps.primarySet', { name: row.name }) }));
    } catch {
      dispatch(snackbarShown({ message: t('tenant.apps.primaryError') }));
    } finally {
      setSettingPrimary(false);
    }
  };
  const roleWord = (role: string) => (role ? t(`tenant.role.${role}`) : '');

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

  if (devices) return <DevicesScreen onBack={() => setDevices(false)} />;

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
          <UbText variant="sectionHead">{t('settings.me.app')}</UbText>
          <UbText variant="caption" tone="muted">{t('settings.me.appHint')}</UbText>
          <UbText variant="fieldLabel" tone="ink2">{t('settings.me.language')}</UbText>
          <UbChips<'en' | 'hi'>
            testID="me-language"
            selected={locale}
            onSelect={l => {
              dispatch(localeChanged(l));
              // Saved to the account, so the website and the next sign-in keep it; quietly, as More does.
              void saveMyLocale(l).catch(() => undefined);
            }}
            chips={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिंदी' }]}
          />
          <UbText variant="fieldLabel" tone="ink2">{t('settings.me.look')}</UbText>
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
          <UbSelectField
            testID="me-opens"
            label={t('settings.me.opens')}
            value={places.find(p => p.value === opensValue)?.label}
            hint={t('settings.me.opensHint')}
            onPress={() => !settingPrimary && places.length && setPicking(true)}
          />
        </View>
        <View style={[styles.card, { backgroundColor: colours.surface }]}>
          <UbText variant="sectionHead">{t('settings.me.businesses')}</UbText>
          <View testID="me-businesses">
            {usable.map((row, i) => (
              <View key={row.id} testID="me-business" style={[styles.business, i < usable.length - 1 && { borderBottomColor: colours.line, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                <UbText variant="body" style={styles.grow}>{row.name}</UbText>
                <UbText testID="me-business-role" variant="body" tone="ink2" align="right" style={styles.role}>{roleWord(row.role)}</UbText>
              </View>
            ))}
          </View>
        </View>
        <View>
          <UbListRow testID="me-devices" title={t('settings.me.devices')} icon="phone" first last chevron onPress={() => setDevices(true)} />
        </View>
        <UbButton testID="me-sign-out" variant="outlineGive" fullWidth busy={leaving} onPress={() => { setLeaving(true); void dispatch(signOut()); }}>
          {t('settings.me.signOut')}
        </UbButton>
      </ScrollView>
      <UbActionSheet open={picking} onClose={() => setPicking(false)} title={t('settings.me.opens')} closeLabel={t('app.common.back')}>
        {places.map(p => (
          <UbSheetOption key={p.value} testID={`me-opens-${p.value}`} label={p.label} selected={p.value === opensValue} onPress={() => void onOpens(p.value)} />
        ))}
      </UbActionSheet>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, flexGrow: 1 },
  card: { borderRadius: 24, padding: 16, gap: 10 },
  business: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  grow: { flex: 1, minWidth: 0 },
  // Room beyond its own width: Devanagari sized to itself was drawn narrower than it is ("मालिक" as "मालि", 720 px, 10 Dec).
  role: { flexShrink: 0, minWidth: '28%' },
});
