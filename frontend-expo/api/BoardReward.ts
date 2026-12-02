import { getApiUrl } from '@/constants/urls';
import { supabase } from '@/api/SupabaseClient';

// Existing claim screen uses this amount until the draw design is approved.
export const BOARD_REWARD = 1000;

export type BoardPrize =
  | { kind: 'blitz'; amount: number }
  | { kind: 'rating_boost' | 'theme_focus' }
  | { kind: 'board_theme' | 'puzzle_theme'; theme: string };

export type PuzzleInventory = {
  boosts: number;
  focuses: number;
  boost_active: boolean;
  queued_theme: string | null;
  version: number;
  currency: number;
  unlocked_themes: string[];
  earned_themes: string[];
  draw_odds: Record<BoardPrize['kind'], number>;
  owned_boards: string[];
  last_reward: BoardPrize | null;
};

export type RatedBoard = {
  id: string;
  useDraw: boolean;
  puzzleIds: string[];
  pieceThemes: string[];
  completedIds: string[];
  themes: string[];
};

type LegacyBoard = Pick<RatedBoard, 'puzzleIds' | 'completedIds'> & { startedAt: string };

async function rewardRequest<T>(path: string, body?: object, expectedUserId?: string | null): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error('Please sign in to use puzzle rewards.');
  if (expectedUserId && session.user.id !== expectedUserId) throw new Error('The signed-in account changed.');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${getApiUrl()}${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error || 'Could not load your rewards. Try again.');
    return result;
  } catch (error) {
    if (controller.signal.aborted) throw new Error('The request timed out. Please try again.');
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export const openRatedBoard = (legacy?: LegacyBoard, userId?: string | null) =>
  rewardRequest<RatedBoard>('/puzzles/board', legacy ? { legacy } : {}, userId);

export const claimBoardReward = (boardId: string, userId?: string | null) =>
  rewardRequest<BoardPrize>('/puzzles/board-reward', { board_id: boardId }, userId);

export const getPuzzleInventory = (userId?: string) => rewardRequest<PuzzleInventory>('/shop/inventory', undefined, userId);

export type ItemSelection = { item: 'rating_boost' } | { item: 'theme_focus'; theme: string | null };
export const activatePuzzleItem = (selection: ItemSelection, version: number, userId?: string) =>
  rewardRequest<PuzzleInventory>('/shop/inventory/activate', { ...selection, version }, userId);
