import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { getApiUrl } from '@/constants/urls';
import { SUPABASE_KEY, SUPABASE_URL } from '@/api/SupabaseClient';

/**
 * - `ok`: the ChessBlitz server answered.
 * - `server`: the internet works (Supabase answered) but the ChessBlitz server did not.
 * - `offline`: nothing answered, so the device has no usable connection.
 */
export type ConnectionStatus = 'ok' | 'server' | 'offline';

/** How long each reachability probe waits before giving up. */
export const PROBE_TIMEOUT_MS = 6000;

// The exact messages fetch rejects with when nothing answers (React Native, Chrome, Safari),
// optionally prefixed with the error name as PostgREST reports them. Anchored, so the app's own
// errors such as "Failed to fetch user" don't count.
const NETWORK_MESSAGE = /^(TypeError: )?(Network request failed|Failed to fetch|Load failed)$/i;

/** True when an error means the request never reached a server, rather than the server saying no. */
export function isNetworkError(error: unknown): boolean {
  if (!error) return false;
  if (isAuthRetryableFetchError(error)) return true;
  const { name, message } = error as { name?: unknown; message?: unknown };
  if (name === 'AbortError' || name === 'TimeoutError') return true;
  return typeof message === 'string' && NETWORK_MESSAGE.test(message);
}

/** Resolves true if `url` answers at all (any HTTP status), false if it can't be reached in time. */
async function answers(url: string, init: RequestInit, needOk: boolean): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return needOk ? response.ok : true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let lastOkAt = 0;

/**
 * Checks the ChessBlitz server and Supabase together, to tell "no internet" from "our server is
 * down". With `maxAgeMs`, a check that passed that recently counts without probing again.
 */
export async function checkConnection({ maxAgeMs = 0 }: { maxAgeMs?: number } = {}): Promise<ConnectionStatus> {
  if (maxAgeMs > 0 && Date.now() - lastOkAt < maxAgeMs) return 'ok';
  const [server, internet] = await Promise.all([
    answers(`${getApiUrl()}/health`, {}, true),
    answers(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_KEY } }, false),
  ]);
  if (server) {
    lastOkAt = Date.now();
    return 'ok';
  }
  return internet ? 'server' : 'offline';
}

/** Forget the last passing check (tests, and after a request fails for network reasons). */
export function resetConnectionCheck(): void {
  lastOkAt = 0;
}

const restoredListeners = new Set<() => void>();

/**
 * Runs `listener` when the connection comes back after the app showed it was down, so a screen
 * that failed to load can try again without waiting for the player to leave and come back.
 * Returns the unsubscribe function.
 */
export function onConnectionRestored(listener: () => void): () => void {
  restoredListeners.add(listener);
  return () => { restoredListeners.delete(listener); };
}

export function announceConnectionRestored(): void {
  restoredListeners.forEach(listener => listener());
}
