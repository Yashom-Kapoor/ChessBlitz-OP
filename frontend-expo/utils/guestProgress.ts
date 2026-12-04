import AsyncStorage from '@react-native-async-storage/async-storage';
import { PUZZLE_THEMES } from '@/constants/PuzzleThemes';
import { boardStorageKey } from '@/context/PuzzleBoardContext';
import type { SavedCompletion } from '@/utils/pendingCompletion';

/**
 * A guest ("Continue without an account") has no account on the server, so their progress lives
 * only on this device, under their anonymous user id. Creating an account starts fresh.
 */
export type GuestProgress = {
  rating: number;
  puzzlesCompleted: number;
  /** How many lessons on the roadmap are finished, in order. */
  lessonsCompleted: number;
  /** One entry per puzzle theme key in PUZZLE_THEMES. */
  themeRatings: Record<string, number>;
};

/** A new account's overall rating (sign-up writes 0), so a guest starts where an account would. */
export const GUEST_START_RATING = 0;
/** The server's rating for a theme a player hasn't been rated in yet. */
export const GUEST_START_THEME_RATING = 1000;
/** The server's Elo K-factor (update_elo in the backend). */
const K = 32;

export const guestProgressKey = (userId: string) => `guestProgress:v1:${userId}`;

export function defaultGuestProgress(): GuestProgress {
  return {
    rating: GUEST_START_RATING,
    puzzlesCompleted: 0,
    lessonsCompleted: 0,
    themeRatings: Object.fromEntries(PUZZLE_THEMES.map(theme => [theme.key, GUEST_START_THEME_RATING])),
  };
}

const isRating = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Reads saved progress back; anything missing or malformed falls back to a fresh start. */
function parseProgress(raw: string | null): GuestProgress {
  const progress = defaultGuestProgress();
  if (!raw) return progress;
  try {
    const saved = JSON.parse(raw);
    if (isRating(saved?.rating)) progress.rating = saved.rating;
    if (Number.isInteger(saved?.puzzlesCompleted) && saved.puzzlesCompleted >= 0) {
      progress.puzzlesCompleted = saved.puzzlesCompleted;
    }
    if (Number.isInteger(saved?.lessonsCompleted) && saved.lessonsCompleted >= 0) {
      progress.lessonsCompleted = saved.lessonsCompleted;
    }
    for (const key of Object.keys(progress.themeRatings)) {
      const value = saved?.themeRatings?.[key];
      if (isRating(value)) progress.themeRatings[key] = value;
    }
  } catch {
    // Unreadable: start fresh.
  }
  return progress;
}

export async function readGuestProgress(userId: string): Promise<GuestProgress> {
  try {
    return parseProgress(await AsyncStorage.getItem(guestProgressKey(userId)));
  } catch {
    return defaultGuestProgress();
  }
}

/** The server's Elo update: `score` is 1 for a solve and 0 for a miss. */
export function updateElo(rating: number, puzzleRating: number, score: number): number {
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  return rating + K * (score - expected);
}

/** Puzzles store themes as a space-separated string or a list. */
function themeNames(themes: unknown): string[] {
  if (typeof themes === 'string') return themes.split(/\s+/).filter(Boolean);
  if (Array.isArray(themes)) return themes.map(String);
  return [];
}

export type GuestResult = { puzzleRating: number; themes?: unknown; completed: boolean };

// One save at a time per player, so two quick results can't overwrite each other.
const writes = new Map<string, Promise<unknown>>();

function queueWrite<T>(userId: string, write: () => Promise<T>): Promise<T> {
  const previous = writes.get(userId) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(write);
  writes.set(userId, next);
  void next.finally(() => { if (writes.get(userId) === next) writes.delete(userId); }).catch(() => undefined);
  return next;
}

/** Saves how many lessons a guest has finished; it only goes up. Returns the saved count. */
export function recordGuestLessons(userId: string, lessonsCompleted: number): Promise<number> {
  return queueWrite(userId, async () => {
    const progress = await readGuestProgress(userId);
    if (lessonsCompleted > progress.lessonsCompleted) {
      progress.lessonsCompleted = lessonsCompleted;
      await AsyncStorage.setItem(guestProgressKey(userId), JSON.stringify(progress));
    }
    return progress.lessonsCompleted;
  });
}

/** Applies one puzzle result the way the server would, saves it, and returns the new numbers. */
export function recordGuestResult(userId: string, result: GuestResult): Promise<SavedCompletion> {
  return queueWrite(userId, async () => {
    const progress = await readGuestProgress(userId);
    const score = result.completed ? 1 : 0;
    progress.rating = Math.round(updateElo(progress.rating, result.puzzleRating, score));
    progress.puzzlesCompleted += 1;

    // Theme keys match case-insensitively (backRankMate vs backrankmate), as on the server.
    const changed: Record<string, number> = {};
    for (const name of themeNames(result.themes)) {
      const key = Object.keys(progress.themeRatings).find(k => k.toLowerCase() === name.toLowerCase());
      if (!key) continue;
      progress.themeRatings[key] = Math.round(updateElo(progress.themeRatings[key], result.puzzleRating, score));
      changed[key] = progress.themeRatings[key];
    }

    await AsyncStorage.setItem(guestProgressKey(userId), JSON.stringify(progress));
    return { userId, rating: progress.rating, puzzlesCompleted: progress.puzzlesCompleted, themeRatings: changed };
  });
}

/** Deletes everything a guest kept on this device: their progress and their Rated board. */
export async function clearGuestData(userId: string): Promise<void> {
  try {
    await AsyncStorage.multiRemove([guestProgressKey(userId), boardStorageKey(userId)]);
  } catch (error) {
    console.warn('Could not clear guest progress:', error);
  }
}
