// Private on-disk cache for raw API responses (.cache/ is gitignored: raw page
// text from other sites is never published). Saves Tavily credits on re-runs.
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./env.ts";

export const CACHE_DIR = path.join(ROOT, ".cache");

/** Hits and misses per namespace this run (a miss is a real, billed call). */
export const cacheStats: Record<string, { hits: number; misses: number }> = {};

function count(namespace: string, hit: boolean) {
  const s = (cacheStats[namespace] ??= { hits: 0, misses: 0 });
  if (hit) s.hits++;
  else s.misses++;
}

function fileFor(namespace: string, key: unknown): string {
  const hash = createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0, 24);
  return path.join(CACHE_DIR, namespace, `${hash}.json`);
}

/** Read a fresh entry without calling anything. Counts a hit only when found. */
export async function peek<T>(namespace: string, key: unknown, ttlHours: number): Promise<{ value: T } | undefined> {
  if (process.env.NO_CACHE === "1") return undefined;
  const file = fileFor(namespace, key);
  try {
    const s = await stat(file);
    if (Date.now() - s.mtimeMs < ttlHours * 3600_000) {
      const value = (JSON.parse(await readFile(file, "utf8")) as { value: T }).value;
      count(namespace, true);
      return { value };
    }
  } catch {
    // miss
  }
  return undefined;
}

/** Store a value fetched outside `cached` (e.g. from a batch). Counts a miss. */
export async function put<T>(namespace: string, key: unknown, value: T): Promise<void> {
  count(namespace, false);
  const file = fileFor(namespace, key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ key, value }, null, 2));
}

export async function cached<T>(
  namespace: string,
  key: unknown,
  ttlHours: number,
  fn: () => Promise<T>,
): Promise<T> {
  const hit = await peek<T>(namespace, key, ttlHours);
  if (hit) return hit.value;
  const value = await fn();
  await put(namespace, key, value);
  return value;
}

/**
 * Delete entries older than `maxAgeDays` (longer than any TTL in use, so only
 * dead entries go). Keeps .cache/, and the CI cache built from it, bounded:
 * each run's event prompts get new keys and would otherwise pile up forever.
 */
export async function pruneCache(maxAgeDays: number): Promise<{ removed: number; kept: number; bytes: number }> {
  const cutoff = Date.now() - maxAgeDays * 86_400_000;
  let removed = 0;
  let kept = 0;
  let bytes = 0;
  let namespaces: string[];
  try {
    namespaces = await readdir(CACHE_DIR);
  } catch {
    return { removed, kept, bytes };
  }
  for (const ns of namespaces) {
    const dir = path.join(CACHE_DIR, ns);
    let files: string[];
    try {
      files = await readdir(dir);
    } catch {
      continue; // not a directory
    }
    for (const f of files) {
      const file = path.join(dir, f);
      const s = await stat(file);
      if (s.mtimeMs < cutoff) {
        await rm(file);
        removed++;
      } else {
        kept++;
        bytes += s.size;
      }
    }
  }
  return { removed, kept, bytes };
}
