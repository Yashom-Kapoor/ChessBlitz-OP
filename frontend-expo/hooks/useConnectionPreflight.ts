import { useCallback, useRef, useState } from 'react';
import { checkConnection, ConnectionStatus, isNetworkError, resetConnectionCheck } from '@/utils/network';

/** Reuse a check that passed this recently instead of probing again on every tap. */
const RECENT_CHECK_MS = 30_000;

/**
 * Runs a sign-in style action only when the ChessBlitz server is reachable. Otherwise it records
 * the problem for `ConnectionAlert` and keeps the action, so Retry can run it again.
 */
export function useConnectionPreflight() {
  const [problem, setProblem] = useState<Exclude<ConnectionStatus, 'ok'> | null>(null);
  const [retrying, setRetrying] = useState(false);
  const pending = useRef<(() => Promise<void>) | null>(null);

  /** For a request that came back with a network error instead of throwing one. */
  const showNetworkProblem = useCallback(() => {
    resetConnectionCheck();
    setProblem('offline');
  }, []);

  const run = useCallback(async (action: () => Promise<void>) => {
    pending.current = action;
    const status = await checkConnection({ maxAgeMs: RECENT_CHECK_MS });
    if (status !== 'ok') {
      setProblem(status);
      return;
    }
    setProblem(null);
    try {
      await action();
    } catch (error) {
      if (!isNetworkError(error)) throw error;
      showNetworkProblem();
    }
  }, [showNetworkProblem]);

  const retry = useCallback(async () => {
    const action = pending.current;
    if (!action) return;
    setRetrying(true);
    try {
      await run(action);
    } finally {
      setRetrying(false);
    }
  }, [run]);

  const cancel = useCallback(() => {
    pending.current = null;
    setProblem(null);
  }, []);

  return { problem, retrying, run, retry, cancel, showNetworkProblem };
}
