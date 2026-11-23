import { useEffect, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, StyleSheet, View } from 'react-native';

import { UbButton, UbEmptyState, UbScreen } from '../design-system';
import { otpCleared, selectAuth } from '../features/auth/redux/authSlice';
import { bootstrapSession, signOut } from '../features/auth/redux/authThunks';
import { LoginScreen } from '../features/auth/screens/LoginScreen';
import { entryDestination, type EntryDestination } from '../features/auth/view-model/entryRoute';
import { PeopleScreen } from '../features/moneybook/screens/PeopleScreen';
import { useTranslation } from '../i18n/useTranslation';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import { space, useColours } from '../theme';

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
export function RootNavigator(): React.JSX.Element {
  const dispatch = useAppDispatch();
  const { status, session, otp } = useAppSelector(selectAuth);
  // Decided once per sign-in, as the web decides it once at the login redirect.
  const [destination, setDestination] = useState<EntryDestination | null>(null);

  useEffect(() => {
    dispatch(bootstrapSession());
  }, [dispatch]);

  useEffect(() => {
    setDestination(session ? entryDestination(session.landing, session.tenants) : null);
  }, [session]);

  // Android's back on the code step goes back to the number, as the web's "Change number" does.
  useEffect(() => {
    if (status !== 'signedOut' || !otp) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dispatch(otpCleared());
      return true;
    });
    return () => sub.remove();
  }, [dispatch, status, otp]);

  if (status === 'booting') return <Splash />;
  if (status === 'bootFailed') return <BootFailed onRetry={() => dispatch(bootstrapSession())} />;
  if (status === 'signedOut' || !session) return <LoginScreen />;
  if (destination?.screen === 'web')
    return (
      <WebOnly
        path={destination.path}
        onMoneyBook={() => setDestination({ screen: 'moneybook' })}
        onSignOut={() => dispatch(signOut())}
      />
    );
  return <PeopleScreen />;
}

function Splash() {
  const colours = useColours();
  return (
    <View testID="screen-splash" style={[styles.centre, { backgroundColor: colours.canvas }]}>
      <ActivityIndicator color={colours.primary500} size="large" />
    </View>
  );
}

function BootFailed({ onRetry }: Readonly<{ onRetry: () => void }>) {
  const { t } = useTranslation();
  return (
    <UbScreen testID="screen-boot-failed">
      <View style={styles.pad}>
        <UbEmptyState
          variant="error"
          title={t('app.boot.error.title')}
          description={t('app.boot.error.body')}
          action={<UbButton onPress={onRetry}>{t('moneybook.common.tryAgain')}</UbButton>}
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
  onMoneyBook,
  onSignOut,
}: Readonly<{ path: string; onMoneyBook: () => void; onSignOut: () => void }>) {
  const { t } = useTranslation();
  return (
    <UbScreen testID="screen-web-only">
      <View style={styles.pad}>
        <UbEmptyState
          variant="firstUse"
          title={t('app.web.title')}
          description={t('app.web.body')}
          action={
            <View style={styles.actions}>
              <UbButton testID="web-only-open" onPress={() => void Linking.openURL(`https://yourkhata.com${path}`)}>
                {t('app.web.open')}
              </UbButton>
              <UbButton testID="web-only-moneybook" variant="outlineNeutral" onPress={onMoneyBook}>
                {t('app.web.moneybook')}
              </UbButton>
              <UbButton variant="ghost" onPress={onSignOut}>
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
