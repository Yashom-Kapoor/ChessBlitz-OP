import React, { act } from 'react';
import { create, ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { boardStorageKey, PuzzleBoardProvider, usePuzzleBoard } from '../PuzzleBoardContext';
import { advanceRatedBoard, claimBoardReward, openRatedBoard, RatedBoard } from '@/api/BoardReward';

jest.mock('@/api/BoardReward', () => ({ openRatedBoard: jest.fn(), claimBoardReward: jest.fn(), advanceRatedBoard: jest.fn() }));
let root: ReactTestRenderer;
let context: NonNullable<ReturnType<typeof usePuzzleBoard>>;
function Consumer() { context = usePuzzleBoard()!; return null; }
const render = (key = 'alice') => <PuzzleBoardProvider key={key} userId={key}><Consumer /></PuzzleBoardProvider>;
const first: RatedBoard = { id: 'server-id', themes: ['pin'], useDraw: true, completedIds: [],
  prize: null, boostsRemaining: 0, focusRequired: false, drawOdds: {},
  puzzleIds: Array.from({ length: 9 }, (_, i) => 'p'+i), pieceThemes: Array(9).fill('pin') };
beforeEach(async () => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  jest.clearAllMocks();
  await AsyncStorage.clear();
  (openRatedBoard as jest.Mock).mockResolvedValue(first);
  (claimBoardReward as jest.Mock).mockResolvedValue({ kind: 'theme_focus' });
  await act(async () => { root = create(render()); });
});
afterEach(async () => { await act(async () => root.unmount()); });

test('resume uses server checkmarks and sends a saved legacy board once', async () => {
  const id = '1800000000000-1';
  await AsyncStorage.setItem(boardStorageKey('alice'), JSON.stringify({ ...first, id, completedIds: ['p1','p2'] }));
  (openRatedBoard as jest.Mock).mockResolvedValue({ ...first, completedIds: ['p1'] });
  await act(async () => { context.ensure(); context.ensure(); });
  expect(openRatedBoard).toHaveBeenCalledTimes(1);
  expect(openRatedBoard).toHaveBeenCalledWith({ puzzleIds: first.puzzleIds, completedIds: ['p1','p2'],
    startedAt: new Date(1800000000000).toISOString() }, 'alice');
  expect(context.board?.completedIds).toEqual(['p1']);
  expect(await AsyncStorage.getItem(boardStorageKey('alice'))).toBeNull();
});

test.each(['{invalid', JSON.stringify({ ...first, id: '1800000000000-2', claimed: true })])(
  'corrupt and paid legacy boards cannot be imported', async saved => {
    await AsyncStorage.setItem(boardStorageKey('alice'), saved);
    await act(async () => { context.ensure(); });
    expect(openRatedBoard).toHaveBeenCalledWith(undefined,'alice');
  });

test('a failed draw can resume after an account switch without publishing the previous request', async () => {
  let finish!: (board: RatedBoard) => void;
  (openRatedBoard as jest.Mock).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  await act(async () => { context.ensure(); });
  await act(async () => { root.update(render('bob')); });
  await act(async () => { finish(first); });
  expect(context.board).toBeNull();
  (openRatedBoard as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await act(async () => { context.ensure(); });
  expect(context.board?.error).toBe('offline');
  await act(async () => { context.retry(); context.retry(); });
  expect(openRatedBoard).toHaveBeenCalledTimes(3);
  expect(openRatedBoard).toHaveBeenLastCalledWith(undefined,'bob');
  expect(context.board?.id).toBe(first.id);
});

test('failed saves reopen pieces and only nine distinct matching solves enable a claim', async () => {
  await act(async () => { context.ensure(); });
  await act(async () => {
    expect(context.complete('other', 'p0')).toBe(false);
    expect(context.complete(first.id, 'missing')).toBe(false);
    expect(context.complete(first.id, 'p0')).toBe(true);
    expect(context.complete(first.id, 'p0')).toBe(false);
    context.undoCompletion(first.id, 'p0');
    await context.claim();
  });
  expect(context.board?.completedIds).toEqual([]);
  expect(claimBoardReward).not.toHaveBeenCalled();
  await act(async () => { first.puzzleIds.forEach(id => context.complete(first.id, id)); });
  (claimBoardReward as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  await act(async () => { await expect(context.claim()).rejects.toThrow('offline'); });
  expect(context.board?.completedIds).toEqual(first.puzzleIds);
  const finished: RatedBoard = { ...first, completedIds: first.puzzleIds, focusRequired: true, prize: { kind: 'theme_focus' } };
  (openRatedBoard as jest.Mock).mockResolvedValue(finished);
  await act(async () => { await Promise.all([context.claim(), context.claim()]); });
  expect(claimBoardReward).toHaveBeenCalledTimes(2);
  expect(context.board?.prize).toEqual(finished.prize);
  await act(async () => { context.ensure(); });
  expect(advanceRatedBoard).not.toHaveBeenCalled();
  (advanceRatedBoard as jest.Mock).mockRejectedValueOnce(new Error('Too few matching puzzles.'));
  await act(async () => { await expect(context.advance('skewer')).rejects.toThrow('Too few'); });
  expect(context.board?.focusRequired).toBe(true);
  (advanceRatedBoard as jest.Mock).mockResolvedValue({ ...first, id: 'next', themes: ['fork'] });
  await act(async () => { await context.advance('fork'); });
  expect(advanceRatedBoard).toHaveBeenLastCalledWith(first.id, 'fork', 'alice');
  expect(context.board?.id).toBe('next');
});

test('a saved ninth solve and a fresh launch both expose the same already-applied boost', async () => {
  await act(async () => { context.ensure(); });
  const finished: RatedBoard = { ...first, completedIds: first.puzzleIds, prize: { kind: 'rating_boost' }, boostsRemaining: 1 };
  await act(async () => { context.confirmCompletion(finished); context.confirmCompletion(first); });
  expect(context.board).toMatchObject({ claimed: true, prize: finished.prize, boostsRemaining: 1 });
  await act(async () => { root.unmount(); });
  (openRatedBoard as jest.Mock).mockResolvedValue(finished);
  await act(async () => { root = create(render()); });
  await act(async () => { context.ensure(); });
  await act(async () => { await expect(context.claim()).resolves.toEqual(finished.prize); });
  expect(claimBoardReward).not.toHaveBeenCalled();
  expect(context.board?.boostsRemaining).toBe(1);
});
