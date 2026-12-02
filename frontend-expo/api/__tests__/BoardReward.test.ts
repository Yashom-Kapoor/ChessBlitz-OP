import { advanceRatedBoard, claimBoardReward, openRatedBoard } from '../BoardReward';
import { supabase } from '../SupabaseClient';

jest.mock('../SupabaseClient', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/constants/urls', () => ({ getApiUrl: () => 'http://localhost:5050' }));
const originalFetch = globalThis.fetch;
const request = jest.fn();
beforeEach(() => {
  request.mockReset();
  globalThis.fetch = request;
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { user: { id: 'alice' }, access_token: 'token' } } });
  request.mockResolvedValue({ ok: true, json: async () => ({ kind: 'blitz', amount: 250 }) });
});
afterEach(() => { globalThis.fetch = originalFetch; });

test('resumes a board, claims its receipt and continues with the current session', async () => {
  await openRatedBoard(undefined, 'alice');
  await expect(claimBoardReward('board-id', 'alice')).resolves.toEqual({ kind: 'blitz', amount: 250 });
  await advanceRatedBoard('board-id', undefined, 'alice');
  const calls = request.mock.calls.map(([url, options]) => [url, options.method, options.body]);
  expect(calls).toEqual([
    ['http://localhost:5050/puzzles/board', 'POST', '{}'],
    ['http://localhost:5050/puzzles/board-reward', 'POST', '{"board_id":"board-id"}'],
    ['http://localhost:5050/puzzles/board/continue', 'POST', '{"board_id":"board-id"}'],
  ]);
  expect(request.mock.calls.every(([, options]) => options.headers.Authorization === 'Bearer token')).toBe(true);
});

test('a failed focus choice identifies the board and preserves the server message', async () => {
  request.mockResolvedValue({ ok: false, json: async () => ({ error: 'Choose an unlocked puzzle theme.' }) });
  await expect(advanceRatedBoard('board-id', 'fork', 'alice')).rejects.toThrow('unlocked');
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ board_id: 'board-id', theme: 'fork' });
});

test('account changes cannot send an old player’s choice or saved board under the new session', async () => {
  await expect(advanceRatedBoard('board-id', 'fork', 'bob')).rejects.toThrow('account changed');
  await expect(openRatedBoard(undefined, 'bob')).rejects.toThrow('account changed');
  expect(request).not.toHaveBeenCalled();
});
