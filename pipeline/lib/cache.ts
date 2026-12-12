// Private on-disk cache for raw API responses (.cache/ is gitignored: raw page
// text from other sites is never published). Saves Tavily credits on re-runs.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { ROOT } from "./env.ts";

const CACHE_DIR = path.join(ROOT, ".cache");

export async function cached<T>(
  namespace: string,
  key: unknown,
  ttlHours: number,
  fn: () => Promise<T>,
): Promise<T> {
  const hash = createHash("sha256").update(JSON.stringify(key)).digest("hex").slice(0, 24);
  const dir = path.join(CACHE_DIR, namespace);
  const file = path.join(dir, `${hash}.json`);
  if (process.env.NO_CACHE !== "1") {
    try {
      const s = await stat(file);
      if (Date.now() - s.mtimeMs < ttlHours * 3600_000) {
        return (JSON.parse(await readFile(file, "utf8")) as { value: T }).value;
      }
    } catch {
      // miss
    }
  }
  const value = await fn();
  await mkdir(dir, { recursive: true });
  await writeFile(file, JSON.stringify({ key, value }, null, 2));
  return value;
}
