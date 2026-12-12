import { tavily } from "@tavily/core";
import type { TavilyExtractOptions, TavilyMapOptions, TavilySearchOptions } from "@tavily/core";
import { requireEnv } from "./env.ts";
import { cached } from "./cache.ts";

export const tvly = tavily({ apiKey: requireEnv("TAVILY_API_KEY") });

// Cached wrappers. Default TTLs: listings change daily, so 12h; override per call.
export function search(query: string, options: TavilySearchOptions = {}, ttlHours = 12) {
  return cached("tavily-search", { query, options }, ttlHours, () => tvly.search(query, options));
}

export function extract(urls: string[], options: TavilyExtractOptions = {}, ttlHours = 12) {
  return cached("tavily-extract", { urls, options }, ttlHours, () => tvly.extract(urls, options));
}

export function map(url: string, options: TavilyMapOptions = {}, ttlHours = 24 * 7) {
  return cached("tavily-map", { url, options }, ttlHours, () => tvly.map(url, options));
}
