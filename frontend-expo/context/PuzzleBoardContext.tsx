import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { advanceRatedBoard, BoardPrize, claimBoardReward, openRatedBoard, RatedBoard } from '@/api/BoardReward';
import { useUnlockedThemes } from '@/hooks/useUnlockedThemes';
import { waitForPendingCompletion } from '@/utils/pendingCompletion';

export type PuzzleBoard = RatedBoard & {
  status: 'ready' | 'loading' | 'error';
  error?: string;
  claimed?: boolean;
};

type BoardContext = {
  board: PuzzleBoard | null;
  ensure: () => void;
  retry: () => void;
  claim: () => Promise<BoardPrize | undefined>;
  advance: (theme?: string) => Promise<void>;
  confirmCompletion: (saved: RatedBoard) => void;
  complete: (boardId: string, puzzleId: string) => boolean;
  undoCompletion: (boardId: string, puzzleId: string) => void;
};

const PuzzleBoardContext = createContext<BoardContext | null>(null);
export const boardStorageKey = (userId: string) => `ratedBoard:v1:${userId}`;
const loading: PuzzleBoard = {
  status: 'loading', id: '', themes: [], pieceThemes: [], puzzleIds: [], completedIds: [], useDraw: false,
  prize: null, boostsRemaining: 0, focusRequired: false,
};

async function readLegacyBoard(key: string) {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) return;
  try {
    const saved = JSON.parse(raw);
    const ids = saved?.puzzleIds;
    const timestamp = typeof saved?.id === 'string' && /^(\d{13})-\d+$/.exec(saved.id);
    if (!timestamp || saved.claimed || !Array.isArray(ids) || ids.length !== 9 || new Set(ids).size !== 9 ||
      !ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100) ||
      !Array.isArray(saved.completedIds) || saved.completedIds.length > 9 ||
      !saved.completedIds.every((id: unknown) => ids.includes(id))) return;
    return { puzzleIds: ids, completedIds: saved.completedIds, startedAt: new Date(Number(timestamp[1])).toISOString() };
  } catch {
    return;
  }
}

export function PuzzleBoardProvider({ userId = null, isGuest = false, children }: {
  userId?: string | null;
  /** Playing without an account: a finished board pays nothing and draws the next one locally. */
  isGuest?: boolean;
  children: React.ReactNode;
}) {
  const unlockedThemes = useUnlockedThemes();
  const unlocked = useRef(unlockedThemes);
  unlocked.current = unlockedThemes;
  const [board, setBoard] = useState<PuzzleBoard | null>(null);
  const current = useRef(board);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const publish = useCallback((next: PuzzleBoard) => {
    if (!mounted.current) return;
    current.current = next;
    setBoard(next);
  }, []);

  const savedIds = useRef<string[]>([]);
  const showBoard = useCallback((active: RatedBoard) => {
    savedIds.current = active.completedIds;
    publish({ ...active, status: 'ready', claimed: !!active.prize });
  }, [publish]);

  const load = useCallback(async () => {
    if (!mounted.current || current.current?.status === 'loading') return;
    publish(loading);
    const key = userId ? boardStorageKey(userId) : null;
    try {
      const saved = key ? await readLegacyBoard(key) : undefined;
      const active = await openRatedBoard(saved, userId);
      showBoard(active);
      if (key && saved) await AsyncStorage.removeItem(key).catch(() => {});
    } catch (error) {
      publish({ ...loading, status: 'error', error: error instanceof Error ? error.message : 'Could not load puzzles. Try again.' });
    }
  }, [userId, publish, showBoard]);

  const ensure = useCallback(() => {
    if (!current.current) void load();
  }, [load]);
  const claiming = useRef(false);
  const claim = useCallback(async () => {
    const finished = current.current;
    if (finished?.prize) return finished.prize;
    if (claiming.current || finished?.status !== 'ready' || finished.claimed || finished.completedIds.length !== 9) return;
    claiming.current = true;
    try {
      if (isGuest) {
        // Loaded here so signed-in boards don't pull the random-set client.
        const { fetchRandomPuzzleSet } = require('@/api/RandomPuzzleSet') as typeof import('@/api/RandomPuzzleSet');
        const themes = finished.themes.length ? finished.themes : unlocked.current;
        const drawn = await fetchRandomPuzzleSet(themes, finished.puzzleIds);
        if (mounted.current && current.current?.id === finished.id) {
          showBoard({
            id: `${Date.now()}-guest`,
            useDraw: false,
            prize: null,
            boostsRemaining: 0,
            focusRequired: false,
            themes: [...themes],
            pieceThemes: drawn.map(puzzle => puzzle.theme),
            puzzleIds: drawn.map(puzzle => puzzle.id),
            completedIds: [],
          });
        }
        return;
      }
      await waitForPendingCompletion();
      const prize = await claimBoardReward(finished.id, userId);
      if (mounted.current && current.current?.id === finished.id) {
        if (finished.useDraw) {
          // A wheel result stays on this board until the player continues.
          const saved = await openRatedBoard(undefined, userId);
          if (current.current?.id === finished.id) showBoard(saved);
        } else {
          await load();
        }
      }
      return prize;
    } finally {
      claiming.current = false;
    }
  }, [isGuest, load, showBoard, userId]);

  const advancing = useRef(false);
  const advance = useCallback(async (theme?: string) => {
    const finished = current.current;
    if (advancing.current || !finished?.prize) return;
    advancing.current = true;
    try {
      const next = await advanceRatedBoard(finished.id, theme, userId);
      if (current.current?.id === finished.id) showBoard(next);
    } finally {
      advancing.current = false;
    }
  }, [showBoard, userId]);

  const confirmCompletion = useCallback((saved: RatedBoard) => {
    const active = current.current;
    if (active?.id !== saved.id || saved.completedIds.length < savedIds.current.length) return;
    savedIds.current = saved.completedIds;
    // Other solves may still be posting. Keep their optimistic checkmarks until they settle.
    publish({ ...saved, status: 'ready', claimed: !!saved.prize,
      completedIds: [...new Set([...saved.completedIds, ...active.completedIds])] });
  }, [publish]);

  const complete = useCallback((boardId: string, puzzleId: string) => {
    const active = current.current;
    if (!mounted.current || active?.status !== 'ready' || active.id !== boardId ||
      !active.puzzleIds.includes(puzzleId) || active.completedIds.includes(puzzleId)) return false;
    publish({ ...active, completedIds: [...active.completedIds, puzzleId] });
    return true;
  }, [publish]);
  const undoCompletion = useCallback((boardId: string, puzzleId: string) => {
    const active = current.current;
    if (active?.id === boardId && !active.claimed && !savedIds.current.includes(puzzleId)) {
      publish({ ...active, completedIds: active.completedIds.filter(id => id !== puzzleId) });
    }
  }, [publish]);
  const value = useMemo(() => ({ board, ensure, retry: load, claim, advance, confirmCompletion, complete, undoCompletion }),
    [board, ensure, load, claim, advance, confirmCompletion, complete, undoCompletion]);
  return <PuzzleBoardContext.Provider value={value}>{children}</PuzzleBoardContext.Provider>;
}

export const usePuzzleBoard = () => useContext(PuzzleBoardContext);
