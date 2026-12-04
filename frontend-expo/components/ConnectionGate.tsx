import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import ConnectionAlert from '@/components/ConnectionAlert';
import { supabase } from '@/api/SupabaseClient';
import { useShop } from '@/context/ShopContext';
import { useUser } from '@/context/UserContext';
import { announceConnectionRestored, checkConnection, ConnectionStatus } from '@/utils/network';

/** A check that passed this recently (for example while signing in) is not repeated. */
export const GATE_RECHECK_MS = 30_000;

/**
 * For a signed-in player: checks the connection at launch and whenever the app comes back to the
 * foreground, and covers the app with a Retry alert while nothing can load. Nothing works offline
 * yet, so the alert has no way to dismiss it other than a connection coming back.
 */
export default function ConnectionGate() {
  const { authUserId, authOffline, loadUser } = useUser();
  const { loadShop } = useShop();
  const [problem, setProblem] = useState<Exclude<ConnectionStatus, 'ok'> | null>(null);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (!authUserId) {
      setProblem(null);
      return;
    }
    // The saved session couldn't be refreshed at launch: there is no network.
    if (authOffline) {
      setProblem('offline');
      return;
    }
    let active = true;
    const check = () => {
      void checkConnection({ maxAgeMs: GATE_RECHECK_MS }).then(status => {
        if (active) setProblem(status === 'ok' ? null : status);
      });
    };
    check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') check(); });
    return () => {
      active = false;
      subscription.remove();
    };
  }, [authUserId, authOffline]);

  const retry = useCallback(async () => {
    setRetrying(true);
    try {
      const status = await checkConnection();
      if (status !== 'ok') {
        setProblem(status);
        return;
      }
      // Refreshes a saved session that expired while offline; UserContext then leaves offline mode.
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        setProblem('offline');
        return;
      }
      setProblem(null);
      void loadUser();
      void loadShop();
      announceConnectionRestored();
    } catch {
      setProblem('offline');
    } finally {
      setRetrying(false);
    }
  }, [loadUser, loadShop]);

  return <ConnectionAlert visible={problem !== null} kind={problem ?? 'offline'} retrying={retrying} onRetry={retry} />;
}
