/**
 * Puzzle results are saved in the background so the player returns to the board right away.
 * Screens that show rating, coins or puzzle counts wait on this before reloading, otherwise they
 * read the old numbers while the save is still in flight.
 */

/** Longest a reload waits for a save before giving up and showing whatever the server has. */
export const PENDING_COMPLETION_TIMEOUT_MS = 5000;

let pending: Promise<void> = Promise.resolve();
let inFlight = 0;

/** Remember an in-flight save. A failed save counts as finished. */
export function trackCompletion(save: Promise<unknown>): void {
  inFlight += 1;
  const settled = save.then(() => undefined, () => undefined).then(() => { inFlight -= 1; });
  pending = Promise.all([pending, settled]).then(() => undefined);
}

/** True while a save is still running, so screens can show a spinner instead of a stale number. */
export function isCompletionPending(): boolean {
  return inFlight > 0;
}

/** Resolves once every save started so far has finished, or after the timeout. Never rejects. */
export function waitForPendingCompletion(timeoutMs = PENDING_COMPLETION_TIMEOUT_MS): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<void>(resolve => { timer = setTimeout(resolve, timeoutMs); });
  return Promise.race([pending, timeout]).finally(() => clearTimeout(timer));
}

/** The player's numbers after a save, straight from the save's response. */
export type SavedCompletion = {
  userId: string;
  rating?: number;
  puzzlesCompleted?: number;
  /** Only the theme columns this puzzle changed. */
  themeRatings: Record<string, number>;
};

const savedListeners = new Set<(saved: SavedCompletion) => void>();

/**
 * Hear about each finished save, so a screen can show the new rating at once instead of waiting
 * for the save and then reloading. Listeners run before the save counts as finished.
 */
export function onCompletionSaved(listener: (saved: SavedCompletion) => void): () => void {
  savedListeners.add(listener);
  return () => { savedListeners.delete(listener); };
}

export function announceCompletionSaved(saved: SavedCompletion): void {
  for (const listener of [...savedListeners]) {
    try {
      listener(saved);
    } catch (error) {
      console.warn('A saved-puzzle listener failed:', error);
    }
  }
}
