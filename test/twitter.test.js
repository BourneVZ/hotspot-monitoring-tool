import { afterEach, expect, it, vi } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createSourceCollectors } from '../src/services/sourceCollectors.js';

afterEach(() => vi.unstubAllEnvs());

const task = { query: 'AI release', sources: ['twitterapi.io'] };
const collect = (fetchImpl) => createSourceCollectors({ config: loadConfig(), fetchImpl }).collect(task);

it('keeps the saved X source and deduplicates matching posts across variants', async () => {
  vi.stubEnv('HOTPULSE_BLIPBIRD_KEY', ' new ');
  vi.stubEnv('TWITTERAPI_IO_API_KEY', 'legacy');
  const fetch = vi.fn(async () => Response.json({ tweets: [
    { id: '42', text: 'AI release', author: { userName: 'demo', followers: 500 }, likeCount: 99 },
    { id: '43', text: 'noise', author: { followers: 0 }, likeCount: 100 },
  ] }));
  const items = await collect(fetch);
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ source: 'twitterapi.io', likeCount: 99 });
  expect(fetch.mock.calls.length).toBeGreaterThan(1);
  for (const [url, init] of fetch.mock.calls) {
    expect(new URL(url).origin).toBe('https://api.blipbird.com');
    expect(new URL(url).searchParams.get('queryType')).toBe('Latest');
    expect(init.headers['X-API-Key']).toBe('new');
    expect(init.redirect).toBe('error');
  }
});

it('keeps the old key on its own host when the opt-in is blank', async () => {
  vi.stubEnv('HOTPULSE_BLIPBIRD_KEY', ' ');
  vi.stubEnv('TWITTERAPI_IO_API_KEY', 'legacy');
  const fetch = vi.fn(async () => new Response(null, { status: 410 }));
  expect(await collect(fetch)).toEqual([]);
  expect(fetch).toHaveBeenCalled();
  for (const [url, init] of fetch.mock.calls) {
    expect(new URL(url).host).toBe('api.twitterapi.io');
    expect(init.headers['X-API-Key']).toBe('legacy');
  }
});

it('does not fetch without either key', async () => {
  vi.stubEnv('TWITTERAPI_IO_API_KEY', '');
  vi.stubEnv('HOTPULSE_BLIPBIRD_KEY', '');
  const fetch = vi.fn();
  expect(await collect(fetch)).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});
