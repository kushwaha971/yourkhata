import { Appearance } from 'react-native';
import * as Keychain from 'react-native-keychain';

/**
 * The person's Look on this phone, the website's `themeSlice` rule (Part 19
 * §19.8.4): Light unless they choose Dark, and the phone's own dark setting is
 * NOT consulted — the product is used in bright shops on cheap screens. Like
 * the website's cookie, the choice belongs to the device, not the account.
 *
 * Applied through `Appearance.setColorScheme`, so every `useColorScheme()` in
 * the app (palette, avatars, status bar) follows it with no second source.
 */
export type ThemeMode = 'light' | 'dark';
const SERVICE = 'yourkhata.theme';

export const applyTheme = (mode: ThemeMode): void =>
  Appearance.setColorScheme(mode);

export const loadTheme = async (): Promise<ThemeMode> => {
  try {
    const stored = await Keychain.getGenericPassword({ service: SERVICE });
    return stored && stored.password === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
};

export const saveTheme = async (mode: ThemeMode): Promise<void> => {
  try {
    await Keychain.setGenericPassword('theme', mode, { service: SERVICE });
  } catch {
    // Not saved: it still applies until the app closes.
  }
};
