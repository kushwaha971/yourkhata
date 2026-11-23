import { Platform } from 'react-native';

/**
 * Where the API is. A development build talks to the local stack that
 * `e2e/serve-api.sh` starts on :8000 — which an Android emulator reaches as
 * 10.0.2.2 and an iOS simulator as localhost. A release build is pointed at
 * the deployed API; nothing secret lives here.
 */
const DEV_HOST = Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000';
const RELEASE_HOST = 'https://yourkhata.com';

export const API_BASE_URL = `${__DEV__ ? DEV_HOST : RELEASE_HOST}/api/v1`;

/** How long one request may take before the app says so — the web's `API_TIMEOUT_MS`. */
export const REQUEST_TIMEOUT_MS = 30_000;
