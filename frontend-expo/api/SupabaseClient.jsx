import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";

const extra = Constants.expoConfig?.extra;

if (!extra?.supabaseUrl || !extra?.supabaseKey) {
  throw new Error("Missing Supabase config in Expo extra");
}

export const SUPABASE_URL = extra.supabaseUrl;
export const SUPABASE_KEY = extra.supabaseKey;

/** Where the signed-in session is saved on the device. */
export const AUTH_STORAGE_KEY = "chessblitz-auth";

const isWeb = Platform.OS === "web";

// Without a storage adapter supabase-js keeps the session in memory on React Native, so every
// launch started signed out. AsyncStorage keeps it across launches, and offline too.
// Not on web: there supabase-js already uses localStorage in the browser, and Expo also renders
// web pages in Node, where AsyncStorage's web version fails because there is no `window`.
export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    ...(isWeb ? {} : { storage: AsyncStorage }),
    storageKey: AUTH_STORAGE_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: isWeb,
  },
});

// Supabase's guidance for React Native: refresh tokens only while the app is in the foreground.
if (!isWeb) {
  AppState.addEventListener("change", (state) => {
    if (state === "active") supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/**
 * The user id of the session saved on this device, or null if there is none. Offline with an
 * expired access token, supabase-js reports no session yet keeps this one for when the network
 * is back, so the app can treat the player as still signed in.
 */
export async function readStoredUserId() {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(AUTH_STORAGE_KEY)) ?? "null");
    const id = saved?.user?.id;
    return typeof id === "string" && id && typeof saved?.refresh_token === "string" ? id : null;
  } catch {
    return null;
  }
}
