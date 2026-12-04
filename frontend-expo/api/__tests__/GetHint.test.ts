/// <reference types="jest" />
import { fetchHint, fetchHintTiers } from '../GetHint';
import { supabase } from '../SupabaseClient';
import { HINT_TIMEOUT_MS } from '@/constants/hints';

jest.mock('../SupabaseClient', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/constants/urls', () => ({ getApiUrl: () => 'http://192.168.1.50:5050' }));

const TIERS = ['Look again.', 'Look for checkmate.', 'Look at your queen.', 'Play Qxf7#.', 'Qxf7# is checkmate.'];
const originalFetch = globalThis.fetch;
const mockFetch = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockFetch.mockReset();
  globalThis.fetch = mockFetch;
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({ data: { session: { access_token: 'token' } } });
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

function respond(body: unknown, ok = true, status = 200) {
  mockFetch.mockResolvedValueOnce({ ok, status, json: async () => body });
}

test('returns every tier for a move', async () => {
  respond({ hint: TIERS[1], tiers: TIERS, source: 'llm', cached: true });
  await expect(fetchHintTiers('00qqD', 2)).resolves.toEqual({ tiers: TIERS, provisional: false });
  expect(mockFetch).toHaveBeenCalledWith('http://192.168.1.50:5050/puzzles/00qqD/hints/2', expect.objectContaining({
    headers: { Authorization: 'Bearer token' },
  }));
});

test('falls back to the single hint when there are no tiers', async () => {
  respond({ hint: 'Look for checkmate.' });
  await expect(fetchHintTiers('00qqD', 2)).resolves.toEqual({ tiers: ['Look for checkmate.'], provisional: false });
});

test('marks stand-in template hints as provisional', async () => {
  respond({ hint: TIERS[1], tiers: TIERS, source: 'template', cached: false });
  await expect(fetchHintTiers('00qqD', 2)).resolves.toEqual({ tiers: TIERS, provisional: true });
  // Stored template hints (e.g. from the batch script) are final.
  respond({ hint: TIERS[1], tiers: TIERS, source: 'template', cached: true });
  await expect(fetchHintTiers('00qqD', 2)).resolves.toEqual({ tiers: TIERS, provisional: false });
});

test('fetchHint returns the single hint', async () => {
  respond({ hint: TIERS[1], tiers: TIERS });
  await expect(fetchHint('00qqD', 2)).resolves.toBe(TIERS[1]);
});

test('passes on the server error message', async () => {
  respond({ error: 'Puzzle not found' }, false, 404);
  await expect(fetchHintTiers('nope', 2)).rejects.toThrow('Puzzle not found');
});

test('gives up after the timeout', async () => {
  jest.useFakeTimers();
  mockFetch.mockImplementationOnce((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => reject(new Error('Aborted')));
  }));
  const result = fetchHintTiers('00qqD', 2);
  const check = expect(result).rejects.toThrow('The hint took too long.');
  await jest.advanceTimersByTimeAsync(HINT_TIMEOUT_MS);
  await check;
});
