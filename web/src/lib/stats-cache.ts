import { api, type LinkStats } from './api';

/*
 * Stats fetched ahead of an open (a row hovered or focused for a moment)
 * or by an earlier open. A fresh entry shows at once without a request; an
 * older one shows while a new request runs underneath.
 */

const FRESH = 30_000;
const KEEP = 120_000;
const MAX = 50;

interface Entry {
  at: number;
  promise: Promise<LinkStats>;
  value?: LinkStats;
}

const cache = new Map<string, Entry>();
const key = (id: number, days: number) => `${id}:${days}`;

function put(k: string, entry: Entry) {
  cache.delete(k);
  cache.set(k, entry);
  // Oldest first in insertion order.
  while (cache.size > MAX) cache.delete(cache.keys().next().value!);
}

/** Start loading a link's stats; repeated calls share one request. */
export function prefetchStats(id: number, days = 30): void {
  const k = key(id, days);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < FRESH) return;
  const entry: Entry = { at: Date.now(), promise: api.stats(id, days) };
  entry.promise.then(
    (value) => (entry.value = value),
    () => cache.get(k) === entry && cache.delete(k),
  );
  put(k, entry);
}

/** Stats to show at once; `fresh` says whether they need a new request. */
export function cachedStats(id: number, days: number): { stats: LinkStats; fresh: boolean } | null {
  const hit = cache.get(key(id, days));
  if (!hit?.value) return null;
  const age = Date.now() - hit.at;
  return age < KEEP ? { stats: hit.value, fresh: age < FRESH } : null;
}

/** A request already on its way, to wait for instead of sending another. */
export function pendingStats(id: number, days: number): Promise<LinkStats> | null {
  const hit = cache.get(key(id, days));
  return hit && !hit.value && Date.now() - hit.at < FRESH ? hit.promise : null;
}

export function rememberStats(id: number, days: number, stats: LinkStats): void {
  put(key(id, days), { at: Date.now(), promise: Promise.resolve(stats), value: stats });
}
