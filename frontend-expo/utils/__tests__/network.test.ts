/// <reference types="jest" />
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import {
  announceConnectionRestored, checkConnection, isNetworkError, onConnectionRestored, PROBE_TIMEOUT_MS, resetConnectionCheck,
} from '../network';

jest.mock('@/api/SupabaseClient', () => ({ SUPABASE_URL: 'https://sb.test', SUPABASE_KEY: 'anon' }));
jest.mock('@/constants/urls', () => ({ getApiUrl: () => 'http://api.test' }));

type Reply = 'ok' | 'error' | 'down' | 'hang';
function mockNetwork(server: Reply, supabase: Reply) {
  const fetchMock = jest.fn((url: string, init?: RequestInit) => {
    const reply = url.startsWith('http://api.test') ? server : supabase;
    if (reply === 'down') return Promise.reject(new TypeError('Network request failed'));
    if (reply === 'hang') {
      return new Promise((_, reject) => init?.signal?.addEventListener('abort', () =>
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))));
    }
    return Promise.resolve({ ok: reply === 'ok', status: reply === 'ok' ? 200 : 500 });
  });
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

beforeEach(() => resetConnectionCheck());

describe('isNetworkError', () => {
  test.each([
    ['fetch could not connect', new TypeError('Network request failed')],
    ['browser fetch failure', new TypeError('Failed to fetch')],
    ['our own timeout', Object.assign(new Error('Aborted'), { name: 'AbortError' })],
    ['supabase auth offline', new AuthRetryableFetchError('Network request failed', 0)],
    ['postgrest error object', { message: 'TypeError: Network request failed', code: '' }],
  ])('%s is a network error', (_label, error) => {
    expect(isNetworkError(error)).toBe(true);
  });

  test.each([
    ['wrong password', { name: 'AuthApiError', message: 'Invalid login credentials', status: 400 }],
    ['a server error', new Error('Failed to fetch user')],
    ['nothing', null],
  ])('%s is not a network error', (_label, error) => {
    expect(isNetworkError(error)).toBe(false);
  });
});

describe('checkConnection', () => {
  test('ok when the ChessBlitz server answers', async () => {
    const fetchMock = mockNetwork('ok', 'ok');
    await expect(checkConnection()).resolves.toBe('ok');
    expect(fetchMock).toHaveBeenCalledWith('http://api.test/health', expect.anything());
    expect(fetchMock).toHaveBeenCalledWith('https://sb.test/auth/v1/health',
      expect.objectContaining({ headers: { apikey: 'anon' } }));
  });

  test('server when the internet works but the ChessBlitz server does not', async () => {
    mockNetwork('down', 'error');
    await expect(checkConnection()).resolves.toBe('server');
    mockNetwork('error', 'ok');
    await expect(checkConnection()).resolves.toBe('server');
  });

  test('offline when nothing answers', async () => {
    mockNetwork('down', 'down');
    await expect(checkConnection()).resolves.toBe('offline');
  });

  test('a probe that never answers times out as unreachable', async () => {
    jest.useFakeTimers();
    try {
      mockNetwork('hang', 'hang');
      const result = checkConnection();
      await jest.advanceTimersByTimeAsync(PROBE_TIMEOUT_MS);
      await expect(result).resolves.toBe('offline');
    } finally {
      jest.useRealTimers();
    }
  });

  test('a recent passing check is reused, a failing one never is', async () => {
    const fetchMock = mockNetwork('ok', 'ok');
    await checkConnection();
    await expect(checkConnection({ maxAgeMs: 30_000 })).resolves.toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    resetConnectionCheck();
    mockNetwork('down', 'down');
    await expect(checkConnection({ maxAgeMs: 30_000 })).resolves.toBe('offline');
    await expect(checkConnection({ maxAgeMs: 30_000 })).resolves.toBe('offline');
  });
});

test('connection-restored listeners run until they unsubscribe', () => {
  const listener = jest.fn();
  const stop = onConnectionRestored(listener);
  announceConnectionRestored();
  stop();
  announceConnectionRestored();
  expect(listener).toHaveBeenCalledTimes(1);
});
