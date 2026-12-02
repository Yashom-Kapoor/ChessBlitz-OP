import Constants from 'expo-constants';

export const LOCAL_API_URL = 'http://127.0.0.1:5050';
export const REMOTE_API_URL = 'https://chessblitzbackend-caz1.onrender.com';

/**
 * Which backend the app talks to. Swap the constant below to point at the deployed API.
 *
 * Call `getApiUrl()` at request time rather than importing the constant directly — a couple of
 * screens used to shadow it with their own hardcoded localhost string, and routing every caller
 * through one accessor is what stops that happening again.
 */
function getLocalApiUrl(): string {
  const configuredUrl =
    process.env.EXPO_PUBLIC_API_URL ||
    process.env.EXPO_API_BASE_URL ||
    (Constants.expoConfig?.extra?.apiBaseUrl as string | undefined);

  if (configuredUrl?.trim()) {
    const url = configuredUrl.trim().replace(/\/+$/, '');
    if (!/(^https?:\/\/)(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(url)) {
      return url;
    }
  }

  const hostUri = Constants.expoConfig?.hostUri || Constants.expoGoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:5050`;
    }
  }

  return LOCAL_API_URL;
}

const API_URL = __DEV__ ? getLocalApiUrl() : REMOTE_API_URL;

export function getApiUrl() {
  return API_URL;
}
