import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { ROOT } from "./env.ts";

// Published data lives in public/data so Vite serves it in dev and copies it into dist.
export const DATA_DIR = path.join(ROOT, "public", "data");

export const paths = {
  sources: (metro: string) => path.join(DATA_DIR, metro, "sources.json"),
  events: (metro: string) => path.join(DATA_DIR, metro, "events.json"),
  artists: () => path.join(DATA_DIR, "artists.json"),
};

export async function readJson<S extends z.ZodType>(file: string, schema: S): Promise<z.infer<S>> {
  return schema.parse(JSON.parse(await readFile(file, "utf8")));
}

/** Validates before writing, so a bad stage never publishes a file the UI can't read. */
export async function writeJson<S extends z.ZodType>(file: string, schema: S, data: z.infer<S>) {
  const valid = schema.parse(data);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(valid, null, 2) + "\n");
}
