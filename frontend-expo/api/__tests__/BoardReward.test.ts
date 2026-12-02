import { activatePuzzleItem, claimBoardReward, getPuzzleInventory, openRatedBoard } from '../BoardReward';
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

test('resumes a board, claims its receipt and reads inventory with the current session', async () => {
  await openRatedBoard(undefined, 'alice');
  await expect(claimBoardReward('board-id', 'alice')).resolves.toEqual({ kind: 'blitz', amount: 250 });
  await getPuzzleInventory('alice');
  const calls = request.mock.calls.map(([url, options]) => [url, options.method, options.body]);
  expect(calls).toEqual([
    ['http://localhost:5050/puzzles/board', 'POST', '{}'],
    ['http://localhost:5050/puzzles/board-reward', 'POST', '{"board_id":"board-id"}'],
    ['http://localhost:5050/shop/inventory', 'GET', undefined],
  ]);
  expect(request.mock.calls.every(([, options]) => options.headers.Authorization === 'Bearer token')).toBe(true);
});

test('theme choice uses the inventory version and a rejected choice surfaces its reason', async () => {
  request.mockResolvedValue({ ok: false, json: async () => ({ error: 'Choose an unlocked puzzle theme.' }) });
  await expect(activatePuzzleItem({ item: 'theme_focus', theme: 'fork' }, 7, 'alice')).rejects.toThrow('unlocked');
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ item: 'theme_focus', theme: 'fork', version: 7 });
});

test('account changes cannot send an old player’s activation or saved board under the new session', async () => {
  await expect(activatePuzzleItem({ item: 'rating_boost' }, 2, 'bob')).rejects.toThrow('account changed');
  await expect(openRatedBoard(undefined, 'bob')).rejects.toThrow('account changed');
  expect(request).not.toHaveBeenCalled();
});
