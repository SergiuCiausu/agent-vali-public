/**
 * Response cache for one run (the Convex job): a site's sitemaps and pages
 * are fetched once, however many pieces are searched on it. Bounded, so a
 * big sitemap can't hold the job's memory.
 */
import type { CachedResponse, ResponseCache } from "./fetcher.ts";

export function memoryCache(maxBytes = 64_000_000): ResponseCache & { size(): number } {
  const map = new Map<string, { v: CachedResponse; bytes: number }>();
  let total = 0;
  return {
    async get(key) {
      return map.get(key)?.v ?? null;
    },
    async set(key, v) {
      const bytes = JSON.stringify(v).length;
      if (bytes > maxBytes) return;
      const old = map.get(key);
      if (old) total -= old.bytes;
      map.set(key, { v, bytes });
      total += bytes;
      // Oldest first.
      for (const [k, e] of map) {
        if (total <= maxBytes) break;
        map.delete(k);
        total -= e.bytes;
      }
    },
    size: () => total,
  };
}
