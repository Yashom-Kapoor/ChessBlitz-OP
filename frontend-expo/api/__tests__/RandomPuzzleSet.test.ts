import { fetchRandomPuzzleSet } from '../RandomPuzzleSet';
import { supabase } from '../SupabaseClient';
jest.mock('../SupabaseClient', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/constants/urls', () => ({ getApiUrl: () => 'http://192.168.1.50:5050' }));
const originalFetch = globalThis.fetch;
const mockFetch = jest.fn();
const themes = ['fork', 'pin'];
// A mixed board: some fork puzzles, some pin puzzles.
const puzzles = Array.from({ length: 9 }, (_, i) => ({
  puzzleid: `p-${i}`, fen: 'fen', moves: 'e2e4', themes: i % 2 ? 'pin endgame' : 'middlegame fork',
}));
beforeEach(() => {
  mockFetch.mockReset();
  globalThis.fetch = mockFetch;
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { access_token: 'token' } } });
  mockFetch.mockResolvedValue({ ok: true, json: async () => puzzles });
});
afterEach(() => { globalThis.fetch = originalFetch; });
test('sends every unlocked theme in one authenticated request and escapes reset exclusions', async () => {
  await expect(fetchRandomPuzzleSet(themes, ['old&id'])).resolves.toEqual(
    puzzles.map((p, i) => ({ id: p.puzzleid, theme: i % 2 ? 'pin' : 'fork' })),
  );
  expect(mockFetch).toHaveBeenCalledTimes(1);
  expect(mockFetch).toHaveBeenCalledWith('http://192.168.1.50:5050/puzzles/random-set/?theme=fork&theme=pin&exclude=old%26id',
    expect.objectContaining({ headers: { Authorization: 'Bearer token' } }));
});
test.each([
  ['too few', puzzles.slice(0, 8)],
  ['duplicates', puzzles.map(() => puzzles[0])],
  ['a theme that is not unlocked', puzzles.map((p, i) => (i === 4 ? { ...p, themes: 'skewer' } : p))],
  ['substring tags', puzzles.map(p => ({ ...p, themes: 'pinning forked' }))],
  ['malformed themes', puzzles.map(p => ({ ...p, themes: [] }))],
  ['missing ID', puzzles.map(p => ({ ...p, puzzleid: '' }))],
  ['non-array', {}],
])('rejects %s instead of showing a broken board', async (_label, response) => {
  mockFetch.mockResolvedValue({ ok: true, json: async () => response });
  await expect(fetchRandomPuzzleSet(themes)).rejects.toThrow('incomplete');
});
test('reset rejects a puzzle from the previous set', async () => {
  await expect(fetchRandomPuzzleSet(themes, ['p-0'])).rejects.toThrow('incomplete');
});
test('no unlocked themes never reaches the server', async () => {
  await expect(fetchRandomPuzzleSet([])).rejects.toThrow('unlocked');
  expect(mockFetch).not.toHaveBeenCalled();
});
test('requires sign in and surfaces backend errors', async () => {
  (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({ data: { session: null } });
  await expect(fetchRandomPuzzleSet(themes)).rejects.toThrow('sign in');
  expect(mockFetch).not.toHaveBeenCalled();
  mockFetch.mockResolvedValue({ ok: false, json: async () => ({ error: 'Not enough puzzles available for this theme.' }) });
  await expect(fetchRandomPuzzleSet(themes)).rejects.toThrow('Not enough');
});
test('a stalled connection times out so the page can offer retry', async () => {
  jest.useFakeTimers();
  try {
    mockFetch.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const result = expect(fetchRandomPuzzleSet(themes)).rejects.toThrow('timed out');
    await jest.advanceTimersByTimeAsync(15000);
    await result;
  } finally { jest.useRealTimers(); }
});
