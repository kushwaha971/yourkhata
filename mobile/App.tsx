import { useMemo } from 'react';

import { IntlProvider } from 'react-intl';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Provider } from 'react-redux';

import { UbSnackbar } from './src/design-system';
import { MESSAGES } from './src/i18n/messages';
import { RootNavigator } from './src/navigation/RootNavigator';
import { makeStore, type AppStore } from './src/store';
import { useAppSelector } from './src/store/hooks';

/** The web's `AppProviders`: store, words, safe areas, and the one snackbar. */
function Localised() {
  const locale = useAppSelector((state) => state.app.locale);
  return (
    // `en-IN` in both, as the web formats: Indian grouping, Latin digits under Hindi too.
    <IntlProvider locale={locale === 'hi' ? 'hi-IN' : 'en-IN'} messages={MESSAGES[locale]} defaultLocale="en-IN">
      <RootNavigator />
      <UbSnackbar />
    </IntlProvider>
  );
}

export default function App({ store: injected }: Readonly<{ store?: AppStore }>) {
  const store = useMemo(() => injected ?? makeStore(), [injected]);
  return (
    <Provider store={store}>
      <SafeAreaProvider>
        <Localised />
      </SafeAreaProvider>
    </Provider>
  );
}
