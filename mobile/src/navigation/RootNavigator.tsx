import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  StyleSheet,
  View,
} from 'react-native';

import { UbButton, UbEmptyState, UbScreen } from '../design-system';
import { otpCleared, selectAuth } from '../features/auth/redux/authSlice';
import { bootstrapSession, refreshSession, signOut } from '../features/auth/redux/authThunks';
import { LoginScreen } from '../features/auth/screens/LoginScreen';
import {
  placeChanged,
  selectBusinesses,
} from '../features/businesses/redux/businessesSlice';
import { LibraryApp } from '../features/library/LibraryApp';
import { LendingApp } from '../features/lending/LendingApp';
import { BusinessApp } from '../features/business/BusinessApp';
import { BusinessesScreen } from '../features/businesses/screens/BusinessesScreen';
import { AppsScreen } from '../features/businesses/screens/AppsScreen';
import { MoneyBookApp } from '../features/moneybook/MoneyBookApp';
import { SetupScreen } from '../features/setup/screens/SetupScreen';
import { useTranslation } from '../i18n/useTranslation';
import { useAppActive } from '../hooks/useAppActive';
import { flush, identify, reset as resetAnalytics, screen } from '../analytics/analytics';
import { themeChanged } from '../store/appSlice';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { applyTheme, loadTheme } from '../theme/themeStore';
import { BRAND, getBrandHex, setBrandHex, space, useColours } from '../theme';

/**
 * Which screen is on, decided from the session — the web's route guard
 * (`RequireSession` + `useAuthRedirect`) as one switch.
 *
 * There is no navigation library yet, deliberately: the app has two screens,
 * and a stack, its native screens package and its gesture handler are three
 * dependencies (ADR-021) for nothing a switch cannot do. The person page is
 * the first screen that is pushed ON TOP of another, and React Navigation
 * comes in with it — proposed in mobile/README.md, not slipped in here.
 */
/** The website's IDLE_RECHECK_MS. */
export const IDLE_RECHECK_MS = 5 * 60 * 1000;

export function RootNavigator(): React.JSX.Element {
  const dispatch = useAppDispatch();
  const { status, session, otp } = useAppSelector(selectAuth);
  const locale = useAppSelector(state => state.app.locale);
  // Decided once per sign-in by the landing rule, then moved only by the person
  // (the hub, a business, Money Book) — see businessesSlice.
  const { place: destination, webApp } = useAppSelector(selectBusinesses);

  useEffect(() => {
    dispatch(bootstrapSession());
    // The saved Look, before anything else is drawn for long; Light until it is read.
    void loadTheme().then(mode => dispatch(themeChanged(mode)));
  }, [dispatch]);
  // Analytics (DEC-017): the account id, the business id and role, the place's
  // name — never a name, number or amount. Off in debug builds.
  useEffect(() => {
    if (status === 'signedIn' && session) {
      const t = session.tenants.find(x => x.id === session.activeTenantId);
      identify(session.userId, t ? { id: t.id, role: t.role } : null, session.locale);
    } else if (status === 'signedOut') {
      screen('login');
      void flush();
      resetAnalytics();
    }
  }, [status, session]);
  useEffect(() => {
    if (status === 'signedIn' && destination) screen(destination.screen);
  }, [status, destination]);
  const theme = useAppSelector(state => state.app.theme);
  useEffect(() => applyTheme(theme), [theme]);

  // The website's SessionBootstrap: back in front after five minutes or more, the session is read
  // again — a role changed, a business removed or a sign-in ended elsewhere shows before the next tap.
  const sessionReadAt = useRef(Date.now());
  useEffect(() => {
    if (session) sessionReadAt.current = Date.now();
  }, [session]);
  useAppActive(() => {
    if (status !== 'signedIn' || Date.now() - sessionReadAt.current < IDLE_RECHECK_MS) return;
    sessionReadAt.current = Date.now();
    void dispatch(refreshSession());
  });

  // Android's back on the code step goes back to the number, as the web's "Change number" does.
  useEffect(() => {
    if (status !== 'signedOut' || !otp) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dispatch(otpCleared());
      return true;
    });
    return () => sub.remove();
  }, [dispatch, status, otp]);

  // WLB-01: the business's colour is set before anything below draws, and the
  // tree is keyed on it so every screen repaints on a switch (the website's WhiteLabelSync).
  // The hub and the person's own Money Book are nobody's business, so they keep the product teal.
  const inBusiness = ['business', 'lending', 'library'].includes(destination?.screen ?? '');
  const brand = session && inBusiness ? (session.brandHex ?? null) : null;
  if (getBrandHex() !== brand) setBrandHex(brand);

  if (status === 'booting') return <Splash />;
  if (status === 'bootFailed')
    return <BootFailed onRetry={() => dispatch(bootstrapSession())} />;
  if (status === 'signedOut' || !session) return <LoginScreen />;
  if (destination?.screen === 'hub') return <BusinessesScreen key={locale} />;
  if (destination?.screen === 'apps') return <AppsScreen key={locale} from={destination.from} />;
  if (destination?.screen === 'setup') return <SetupScreen key={locale} />;
  if (destination?.screen === 'business')
    return <BusinessApp key={`${locale}:${session.activeTenantId}:${brand ?? ''}`} />;
  if (destination?.screen === 'lending')
    return <LendingApp key={`${locale}:${session.activeTenantId}:${brand ?? ''}`} />;
  if (destination?.screen === 'library')
    return <LibraryApp key={`${locale}:${session.activeTenantId}:${brand ?? ''}`} />;
  if (destination?.screen === 'web')
    return (
      <WebOnly
        key={locale}
        path={destination.path}
        app={webApp}
        onHub={() => dispatch(placeChanged({ screen: 'hub' }))}
        onMoneyBook={() => dispatch(placeChanged({ screen: 'moneybook' }))}
        onSignOut={() => dispatch(signOut())}
      />
    );
  // Remounted when the language changes: Android keeps a Text's measured width
  // across a font change, so words already on screen in English stayed that
  // wide in Hindi and were cut ("देने हैं" drawn as "देने"), seen on the emulator.
  return <MoneyBookApp key={`${locale}:${destination?.screen === 'moneybook' ? destination.tab ?? '' : ''}`} initialTab={destination?.screen === 'moneybook' ? destination.tab : undefined} />;
}

function Splash() {
  const colours = useColours();
  return (
    <View
      testID="screen-splash"
      style={[styles.centre, { backgroundColor: colours.canvas }]}
    >
      <ActivityIndicator color={BRAND.teal} size="large" />
    </View>
  );
}

function BootFailed({ onRetry }: Readonly<{ onRetry: () => void }>) {
  const { t } = useTranslation();
  return (
    <UbScreen testID="screen-boot-failed" kind="form">
      <View style={styles.pad}>
        <UbEmptyState
          icon="wifi"
          tone="give"
          alert
          title={t('app.boot.error.title')}
          description={t('app.boot.error.body')}
          action={
            <UbButton fullWidth onPress={onRetry}>
              {t('app.common.tryAgain')}
            </UbButton>
          }
        />
      </View>
    </UbScreen>
  );
}

/**
 * Where the web would have sent this person is not in the app yet (a starred
 * business, the operator console, an invitation). Saying so honestly, with a
 * way to the website and a way to Money Book, beats dropping them somewhere
 * they did not expect.
 */
function WebOnly({
  path,
  app,
  onHub,
  onMoneyBook,
  onSignOut,
}: Readonly<{
  path: string;
  app: { readonly name: string; readonly app: string } | null;
  onHub: () => void;
  onMoneyBook: () => void;
  onSignOut: () => void;
}>) {
  const { t } = useTranslation();
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onHub();
      return true;
    });
    return () => sub.remove();
  }, [onHub]);
  const appName = app ? t(`app.name.${app.app}`) : '';
  return (
    <UbScreen
      testID="screen-web-only"
      kind="form"
      back={{
        label: t('app.hub.back'),
        onPress: onHub,
        testID: 'web-only-back',
      }}
    >
      <View style={styles.pad}>
        <UbEmptyState
          icon="globe"
          title={
            app ? t('app.web.appTitle', { app: appName }) : t('app.web.title')
          }
          description={
            app
              ? t('app.web.appBody', { name: app.name, app: appName })
              : t('app.web.body')
          }
          action={
            <View style={styles.actions}>
              <UbButton
                testID="web-only-open"
                onPress={() =>
                  void Linking.openURL(`https://yourkhata.com${path}`)
                }
              >
                {t('app.web.open')}
              </UbButton>
              <UbButton
                testID="web-only-moneybook"
                variant="outline"
                onPress={onMoneyBook}
              >
                {t('app.web.moneybook')}
              </UbButton>
              <UbButton variant="text" onPress={onSignOut}>
                {t('app.signOut')}
              </UbButton>
            </View>
          }
        />
      </View>
    </UbScreen>
  );
}

const styles = StyleSheet.create({
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pad: { padding: space[4], paddingTop: space[10] },
  actions: { gap: space[2], alignItems: 'stretch' },
});
