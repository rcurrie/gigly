import { tavily } from "@tavily/core";
import type { TavilyExtractOptions, TavilyMapOptions, TavilySearchOptions } from "@tavily/core";
import { requireEnv } from "./env.ts";
import { cached } from "./cache.ts";

export const tvly = tavily({ apiKey: requireEnv("TAVILY_API_KEY") });

/** Real (uncached) Tavily calls this run and the credits Tavily reported for them. */
export const tavilyUsage: Record<"search" | "extract" | "map", { calls: number; credits: number }> = {
  search: { calls: 0, credits: 0 },
  extract: { calls: 0, credits: 0 },
  map: { calls: 0, credits: 0 },
};

// includeUsage is added outside the cache key, so existing cache entries still hit.
async function counted<T extends { usage?: { credits?: number } }>(
  method: keyof typeof tavilyUsage,
  call: () => Promise<T>,
): Promise<T> {
  const r = await call();
  tavilyUsage[method].calls++;
  tavilyUsage[method].credits += r.usage?.credits ?? 0;
  return r;
}

// Cached wrappers. Default TTLs: listings change daily, so 12h (each weekly run
// re-fetches them; a same-day re-run reuses them); override per call.
export function search(query: string, options: TavilySearchOptions = {}, ttlHours = 12) {
  return cached("tavily-search", { query, options }, ttlHours, () =>
    counted("search", () => tvly.search(query, { ...options, includeUsage: true })),
  );
}

export function extract(urls: string[], options: TavilyExtractOptions = {}, ttlHours = 12) {
  return cached("tavily-extract", { urls, options }, ttlHours, () =>
    counted("extract", () => tvly.extract(urls, { ...options, includeUsage: true })),
  );
}

export function map(url: string, options: TavilyMapOptions = {}, ttlHours = 24 * 7) {
  return cached("tavily-map", { url, options }, ttlHours, () =>
    counted("map", () => tvly.map(url, { ...options, includeUsage: true })),
  );
}
