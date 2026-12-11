import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, type LinkStats } from './api';
import { cachedStats, pendingStats, prefetchStats, rememberStats } from './stats-cache';

vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  api: { stats: vi.fn() },
}));

const sample = (clicks: number) => ({ clicks }) as unknown as LinkStats;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.mocked(api.stats).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('stats cache', () => {
  it('shares one request, then serves it fresh, then stale, then not at all', async () => {
    vi.mocked(api.stats).mockResolvedValue(sample(3));
    prefetchStats(1, 30);
    prefetchStats(1, 30);
    expect(api.stats).toHaveBeenCalledTimes(1);
    expect(pendingStats(1, 30)).not.toBeNull();
    expect(cachedStats(1, 30)).toBeNull();

    await pendingStats(1, 30);
    expect(pendingStats(1, 30)).toBeNull();
    expect(cachedStats(1, 30)).toEqual({ stats: sample(3), fresh: true });
    // Another range is another entry.
    expect(cachedStats(1, 7)).toBeNull();

    vi.setSystemTime(31_000);
    expect(cachedStats(1, 30)).toEqual({ stats: sample(3), fresh: false });
    vi.setSystemTime(121_000);
    expect(cachedStats(1, 30)).toBeNull();
  });

  it('forgets a failed request so the next hover asks again', async () => {
    vi.mocked(api.stats).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(sample(1));
    prefetchStats(2, 30);
    await pendingStats(2, 30)?.catch(() => {});
    expect(pendingStats(2, 30)).toBeNull();
    prefetchStats(2, 30);
    expect(api.stats).toHaveBeenCalledTimes(2);
  });

  it('keeps what an open loaded without another request', () => {
    rememberStats(3, 7, sample(9));
    prefetchStats(3, 7);
    expect(api.stats).not.toHaveBeenCalled();
    expect(cachedStats(3, 7)).toEqual({ stats: sample(9), fresh: true });
  });
});
