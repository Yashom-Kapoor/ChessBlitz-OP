import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BoardPrize, claimBoardReward, openRatedBoard, RatedBoard } from '@/api/BoardReward';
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
  claim: (advance?: boolean) => Promise<BoardPrize | undefined>;
  complete: (boardId: string, puzzleId: string) => boolean;
  undoCompletion: (boardId: string, puzzleId: string) => void;
};

const PuzzleBoardContext = createContext<BoardContext | null>(null);
export const boardStorageKey = (userId: string) => `ratedBoard:v1:${userId}`;
const loading: PuzzleBoard = {
  status: 'loading', id: '', themes: [], pieceThemes: [], puzzleIds: [], completedIds: [], useDraw: false,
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

export function PuzzleBoardProvider({ userId = null, children }: { userId?: string | null; children: React.ReactNode }) {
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

  const load = useCallback(async () => {
    if (!mounted.current || current.current?.status === 'loading') return;
    publish(loading);
    const key = userId ? boardStorageKey(userId) : null;
    try {
      const saved = key ? await readLegacyBoard(key) : undefined;
      const active = await openRatedBoard(saved, userId);
      publish({ ...active, status: 'ready' });
      if (key && saved) await AsyncStorage.removeItem(key).catch(() => {});
    } catch (error) {
      publish({ ...loading, status: 'error', error: error instanceof Error ? error.message : 'Could not load puzzles. Try again.' });
    }
  }, [userId, publish]);

  const ensure = useCallback(() => {
    if (!current.current || current.current.claimed) void load();
  }, [load]);
  const claiming = useRef(false);
  const claim = useCallback(async (advance = true) => {
    const finished = current.current;
    if (claiming.current || finished?.status !== 'ready' || finished.claimed || finished.completedIds.length !== 9) return;
    claiming.current = true;
    try {
      await waitForPendingCompletion();
      const prize = await claimBoardReward(finished.id, userId);
      if (mounted.current && current.current?.id === finished.id) {
        publish({ ...finished, claimed: true });
        if (advance) await load();
      }
      return prize;
    } finally {
      claiming.current = false;
    }
  }, [load, publish, userId]);

  const complete = useCallback((boardId: string, puzzleId: string) => {
    const active = current.current;
    if (!mounted.current || active?.status !== 'ready' || active.id !== boardId ||
      !active.puzzleIds.includes(puzzleId) || active.completedIds.includes(puzzleId)) return false;
    publish({ ...active, completedIds: [...active.completedIds, puzzleId] });
    return true;
  }, [publish]);
  const undoCompletion = useCallback((boardId: string, puzzleId: string) => {
    const active = current.current;
    if (active?.id === boardId && !active.claimed) {
      publish({ ...active, completedIds: active.completedIds.filter(id => id !== puzzleId) });
    }
  }, [publish]);
  const value = useMemo(() => ({ board, ensure, retry: load, claim, complete, undoCompletion }),
    [board, ensure, load, claim, complete, undoCompletion]);
  return <PuzzleBoardContext.Provider value={value}>{children}</PuzzleBoardContext.Provider>;
}

export const usePuzzleBoard = () => useContext(PuzzleBoardContext);
