import * as Keychain from 'react-native-keychain';

/**
 * Where a native session lives. The web keeps its tokens in httpOnly cookies
 * so page JavaScript can never read them; the app's equivalent is the
 * platform's secure store (iOS Keychain, Android Keystore-backed storage),
 * never AsyncStorage or a file, which any backup or rooted phone would read.
 *
 * The access token is also held in memory for the request path: it lives
 * fifteen minutes, and reading the Keychain on every request would put a
 * native round trip in front of each one.
 */
const SERVICE = 'in.yourkhata.session';

export interface SessionTokens {
  readonly access: string;
  readonly refresh: string;
}

let memory: SessionTokens | null = null;

export const tokenStore = {
  current(): SessionTokens | null {
    return memory;
  },

  async load(): Promise<SessionTokens | null> {
    if (memory) return memory;
    const stored = await Keychain.getGenericPassword({ service: SERVICE });
    if (!stored) return null;
    try {
      const parsed = JSON.parse(stored.password) as Partial<SessionTokens>;
      memory =
        typeof parsed.access === 'string' && typeof parsed.refresh === 'string'
          ? { access: parsed.access, refresh: parsed.refresh }
          : null;
    } catch {
      memory = null;
    }
    return memory;
  },

  async save(tokens: SessionTokens): Promise<void> {
    memory = tokens;
    await Keychain.setGenericPassword('session', JSON.stringify(tokens), {
      service: SERVICE,
      accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },

  async clear(): Promise<void> {
    memory = null;
    await Keychain.resetGenericPassword({ service: SERVICE });
  },
};
