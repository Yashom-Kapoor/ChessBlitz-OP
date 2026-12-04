import '@/test-utils/puzzleScreenMocks';
import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import { Chess } from 'chess.js';
import DemoPuzzle from '@/app/puzzles/demo_puzzle';
import { PuzzleBoardProvider, usePuzzleBoard } from '@/context/PuzzleBoardContext';
import { openRatedBoard } from '@/api/BoardReward';
import { PUZZLES, fakeBoard, solvedPrompt, toSupabasePuzzle } from '@/test-utils/puzzleScreen';

jest.mock('@/api/BoardReward', () => ({ openRatedBoard: jest.fn() }));
let root: ReactTestRenderer;
let context: NonNullable<ReturnType<typeof usePuzzleBoard>>;
const dismissTo = jest.fn();
const back = jest.fn();
let params: Record<string, string>;
function Capture() { context = usePuzzleBoard()!; return null; }
const tree = (play = false) => <PuzzleBoardProvider><Capture />{play && <DemoPuzzle />}</PuzzleBoardProvider>;
const wait = async (ms = 1000) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };
beforeEach(async () => {
  jest.useFakeTimers();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  dismissTo.mockClear();
  back.mockClear();
  solvedPrompt.props = null;
  params = {};
  jest.spyOn(jest.requireMock('expo-router'), 'useLocalSearchParams').mockImplementation(() => params);
  jest.spyOn(jest.requireMock('expo-router'), 'useRouter').mockReturnValue({ dismissTo, back });
  fakeBoard.puzzle = toSupabasePuzzle(PUZZLES[0]);
  const ids = [fakeBoard.puzzle.puzzleid, ...Array.from({ length: 8 }, (_, i) => `other-${i}`)];
  (openRatedBoard as jest.Mock).mockResolvedValue({ id: 'board-1', puzzleIds: ids, completedIds: [], pieceThemes: ids.map(() => 'fork'), themes: ['fork'], useDraw: true });
  await act(async () => { root = create(tree()); });
  await act(async () => { context.ensure(); });
  params = { puzzle: fakeBoard.puzzle.puzzleid, boardSession: context.board!.id };
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  jest.clearAllTimers();
  jest.useRealTimers();
  jest.restoreAllMocks();
});
async function solve() {
  const moves = fakeBoard.puzzle.moves.split(' ');
  for (let i = 1; i < moves.length; i += 2) {
    await act(async () => { fakeBoard.userMove(moves[i]); });
    await wait();
  }
}

test('a solved puzzle checks its piece and shows the solved prompt; Restart replays without resubmitting, Exit returns to the board', async () => {
  const supabase = jest.requireMock('@/api/SupabaseClient').supabase;
  jest.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: { access_token: 't', user: { id: 'alice' } } } });
  const submit = jest.spyOn(jest.requireMock('@/api/PostCompleted'), 'postCompletedPuzzle');
  await act(async () => { root.update(tree(true)); });
  await wait(600);
  expect(fakeBoard.props.puzzleId).toBe(fakeBoard.puzzle.puzzleid);
  const expected = fakeBoard.puzzle.moves.split(' ')[1];
  const wrong = new Chess(fakeBoard.game.fen()).moves({ verbose: true })
    .map(move => move.from + move.to + (move.promotion ?? '')).find(move => move !== expected)!;
  await act(async () => { fakeBoard.userMove(wrong); });
  await wait();
  expect(context.board!.completedIds).toEqual([]);
  expect(dismissTo).not.toHaveBeenCalled();
  await solve();
  expect(context.board!.completedIds).toEqual([fakeBoard.puzzle.puzzleid]);
  expect(submit).toHaveBeenCalledTimes(1);
  expect(submit).toHaveBeenCalledWith(expect.objectContaining({
    puzzleid: fakeBoard.puzzle.puzzleid, completed: true, boardId: context.board!.id,
  }));
  // The player stays on the puzzle: no automatic return, and the prompt comes up after a beat.
  expect(dismissTo).not.toHaveBeenCalled();
  await wait();
  expect(solvedPrompt.props.visible).toBe(true);
  // Restart plays it again from the start; the solve already counted, so nothing is posted again.
  await act(async () => { solvedPrompt.props.onRestart(); });
  expect(solvedPrompt.props.visible).toBe(false);
  await wait();
  expect(submit).toHaveBeenCalledTimes(1);
  expect(context.board!.completedIds).toEqual([fakeBoard.puzzle.puzzleid]);
  await act(async () => { solvedPrompt.props.onExit(); });
  expect(dismissTo).toHaveBeenCalledTimes(1);
  expect(dismissTo).toHaveBeenCalledWith('/(tabs)/puzzles');
});

test('leaving an unfinished puzzle does not complete its piece', async () => {
  await act(async () => { root.update(tree(true)); });
  await wait(600);
  await act(async () => { root.update(tree(false)); });
  expect(context.board!.completedIds).toEqual([]);
  expect(dismissTo).not.toHaveBeenCalled();
});

test.each(['random', 'expired board'])('%s completion never checks a piece or forces a return', async kind => {
  params = kind === 'random' ? {} : { ...params, boardSession: 'expired' };
  await act(async () => { root.update(tree(true)); });
  await wait(600);
  await solve();
  expect(context.board!.completedIds).toEqual([]);
  expect(dismissTo).not.toHaveBeenCalled();
  await wait();
  expect(solvedPrompt.props.visible).toBe(true);
  // With no board to return to, Exit just goes back.
  await act(async () => { solvedPrompt.props.onExit(); });
  expect(back).toHaveBeenCalledTimes(1);
  expect(dismissTo).not.toHaveBeenCalled();
});
