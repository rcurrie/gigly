import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { requireEnv } from "./env.ts";
import { cached, peek, put } from "./cache.ts";

// Set the base URL explicitly: shells launched from Claude Code can carry an
// ANTHROPIC_BASE_URL meant for Claude Code itself, which this pipeline must not use.
export const claude = new Anthropic({
  apiKey: requireEnv("ANTHROPIC_API_KEY"),
  baseURL: process.env.PIPELINE_ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
});

const DEFAULT_MODEL = "claude-haiku-5-5";

export type Stage = "events" | "artists";

/**
 * Model per stage: EVENTS_MODEL / ARTISTS_MODEL, else PIPELINE_MODEL, else Haiku.
 * Empty strings count as unset (GitHub passes an unset repo variable as "").
 */
export function modelFor(stage?: Stage): string {
  const specific = stage === "events" ? process.env.EVENTS_MODEL : stage === "artists" ? process.env.ARTISTS_MODEL : undefined;
  return specific || process.env.PIPELINE_MODEL || DEFAULT_MODEL;
}

/** Fallback model (no stage given). Kept for scripts like smoke.ts. */
export const MODEL = modelFor();

// Server-side refusal fallback exists for the Opus/Sonnet/Fable lines, not Haiku.
const supportsFallbacks = (model: string) => !model.startsWith("claude-haiku");

type Effort = "low" | "medium" | "high";

// ---------------------------------------------------------------------------
// Usage ledger: every real (uncached) call adds its `usage` here.

export interface UsageRow {
  model: string;
  mode: "direct" | "batch";
  calls: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}
export const claudeUsage = new Map<string, UsageRow>();

function record(model: string, mode: UsageRow["mode"], u: Anthropic.Usage | Anthropic.Beta.BetaUsage) {
  const k = `${model}|${mode}`;
  const row = claudeUsage.get(k) ?? { model, mode, calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  row.calls++;
  row.input += u.input_tokens;
  row.output += u.output_tokens;
  row.cacheRead += u.cache_read_input_tokens ?? 0;
  row.cacheWrite += u.cache_creation_input_tokens ?? 0;
  claudeUsage.set(k, row);
}

// USD per million tokens (input, output), standard API rates, Dec 2026.
// Batch is half price. Cache reads are 0.1x input, cache writes 1.25x.
const PRICES: [prefix: string, input: number, output: number][] = [
  ["claude-haiku-5-5", 0.1, 0.5],
  ["claude-sonnet-5", 2, 10], // sonnet-5 and sonnet-5-5
  ["claude-opus-5-5", 4, 20],
  ["claude-opus", 5, 25],
  ["claude-fable-5-2", 8, 40],
  ["claude-fable", 10, 50],
];

/** Estimated USD for a usage row, or null for a model not in the price table. */
export function costOf(r: UsageRow): number | null {
  const p = PRICES.find(([prefix]) => r.model.startsWith(prefix));
  if (!p) return null;
  const [, inP, outP] = p;
  const usd = (r.input * inP + r.cacheRead * inP * 0.1 + r.cacheWrite * inP * 1.25 + r.output * outP) / 1e6;
  return r.mode === "batch" ? usd / 2 : usd;
}

// ---------------------------------------------------------------------------

export interface StructuredRequest<S extends z.ZodType> {
  name: string; // cache namespace + label in errors, e.g. "events" or "artist-identity"
  stage?: Stage; // picks the model; omit for the fallback model
  schema: S;
  system: string;
  user: string;
  effort?: Effort;
  ttlHours?: number;
}

const DEFAULT_TTL = 24 * 7;
const MAX_TOKENS = 16000;

// The key's field is still named MODEL so caches written before the split keep hitting.
const cacheKey = (model: string, r: StructuredRequest<z.ZodType>) => ({
  MODEL: model,
  system: r.system,
  user: r.user,
  effort: r.effort ?? "low",
});

/** One direct call (no cache). */
async function callDirect<S extends z.ZodType>(model: string, req: StructuredRequest<S>): Promise<z.infer<S>> {
  const { name, schema, system, user, effort = "low" } = req;
  const response = await claude.beta.messages.parse({
    model,
    max_tokens: MAX_TOKENS,
    // Server-side fallback: if a safety classifier declines, the API retries on
    // a fallback model inside the same call (only on models that support it).
    ...(supportsFallbacks(model) ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: user }],
  });
  record(model, "direct", response.usage);
  if (response.stop_reason === "refusal") {
    throw new Error(`[${name}] refused: ${response.stop_details?.explanation ?? "no detail"}`);
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error(`[${name}] hit max_tokens; split the input`);
  }
  if (response.parsed_output == null) {
    throw new Error(`[${name}] no parsed output (stop_reason=${response.stop_reason})`);
  }
  return response.parsed_output as z.infer<S>;
}

/**
 * One structured-output call: returns data matching `schema`, or throws.
 * Cached by (model, system, user, effort) so re-runs don't re-bill identical prompts.
 */
export async function structured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<z.infer<S>> {
  const model = modelFor(req.stage);
  return cached(`claude-${req.name}`, cacheKey(model, req), req.ttlHours ?? DEFAULT_TTL, () => callDirect(model, req));
}

// ---------------------------------------------------------------------------
// Many calls at once, optionally through the Message Batches API (half price).

export interface ManyOptions {
  batch: boolean;
  /** Concurrency for direct calls (and for the fallback after a batch). */
  concurrency: number;
  /** How long to wait for a batch before cancelling it and going direct. */
  batchTimeoutMs: number;
  pollMs?: number;
}

/** What happened in the batch path this run, for the summary. */
export const batchReport: { id: string; submitted: number; succeeded: number; failed: number; waitedSec: number; timedOut: boolean }[] = [];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Run every request; each slot is the parsed value or the Error it failed with.
 * Cache hits never reach the API. With `batch`, the misses go into one Message
 * Batch; whatever the batch does not return in time (or returns as an error)
 * is retried as direct calls, so a slow batch costs time, never data.
 */
export async function structuredMany<S extends z.ZodType>(
  reqs: StructuredRequest<S>[],
  opts: ManyOptions,
): Promise<(z.infer<S> | Error)[]> {
  const out: (z.infer<S> | Error | undefined)[] = new Array(reqs.length);
  const misses: number[] = [];
  await Promise.all(
    reqs.map(async (r, i) => {
      const hit = await peek<z.infer<S>>(`claude-${r.name}`, cacheKey(modelFor(r.stage), r), r.ttlHours ?? DEFAULT_TTL);
      if (hit) out[i] = hit.value;
      else misses.push(i);
    }),
  );
  misses.sort((a, b) => a - b);

  let direct = misses;
  if (opts.batch && misses.length) {
    try {
      const got = await runBatch(misses.map((i) => ({ i, req: reqs[i]! })), opts);
      for (const [i, v] of got) out[i] = v;
      direct = misses.filter((i) => !got.has(i));
      if (direct.length) console.warn(`  batch: ${direct.length} request(s) not returned by the batch; running them directly`);
    } catch (e) {
      console.warn(`  batch: FAILED (${(e as Error).message}); running all ${misses.length} directly`);
    }
  }

  // Direct calls, `concurrency` at a time.
  let next = 0;
  const worker = async () => {
    while (next < direct.length) {
      const i = direct[next++]!;
      const r = reqs[i]!;
      const model = modelFor(r.stage);
      try {
        const v = await callDirect(model, r);
        await put(`claude-${r.name}`, cacheKey(model, r), v);
        out[i] = v;
      } catch (e) {
        out[i] = e as Error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, worker));
  return out.map((v) => (v === undefined ? new Error("no result") : v));
}

/** Submit one batch, poll until it ends or times out, return the parsed successes by index. */
async function runBatch<S extends z.ZodType>(
  items: { i: number; req: StructuredRequest<S> }[],
  opts: ManyOptions,
): Promise<Map<number, z.infer<S>>> {
  const started = Date.now();
  const formats = new Map(items.map(({ i, req }) => [i, betaZodOutputFormat(req.schema)]));
  const batch = await claude.messages.batches.create({
    requests: items.map(({ i, req }) => {
      const fmt = formats.get(i)!;
      return {
        custom_id: `r${i}`,
        params: {
          model: modelFor(req.stage),
          max_tokens: MAX_TOKENS,
          // Batches reject `fallbacks`; a refusal comes back here and is retried directly.
          output_config: { effort: req.effort ?? "low", format: { type: "json_schema" as const, schema: fmt.schema } },
          system: req.system,
          messages: [{ role: "user" as const, content: req.user }],
        },
      };
    }),
  });
  const report = { id: batch.id, submitted: items.length, succeeded: 0, failed: 0, waitedSec: 0, timedOut: false };
  batchReport.push(report);
  console.log(`  batch ${batch.id}: ${items.length} request(s) submitted`);

  const pollMs = opts.pollMs ?? 30_000;
  let status = batch.processing_status;
  while (status !== "ended" && Date.now() - started < opts.batchTimeoutMs) {
    await sleep(pollMs);
    const b = await claude.messages.batches.retrieve(batch.id);
    status = b.processing_status;
    const c = b.request_counts;
    console.log(`  batch ${batch.id}: ${status} (${c.succeeded} done, ${c.processing} processing) after ${Math.round((Date.now() - started) / 1000)}s`);
  }
  if (status !== "ended") {
    // Cancel so the rest is not billed twice, then take whatever finished.
    report.timedOut = true;
    console.warn(`  batch ${batch.id}: not done after ${Math.round(opts.batchTimeoutMs / 60_000)} min; cancelling`);
    await claude.messages.batches.cancel(batch.id).catch(() => undefined);
    const cancelDeadline = Date.now() + 120_000;
    while (status !== "ended" && Date.now() < cancelDeadline) {
      await sleep(10_000);
      status = (await claude.messages.batches.retrieve(batch.id)).processing_status;
    }
  }
  report.waitedSec = Math.round((Date.now() - started) / 1000);
  const got = new Map<number, z.infer<S>>();
  if (status !== "ended") return got;

  const byId = new Map(items.map((it) => [`r${it.i}`, it]));
  for await (const res of await claude.messages.batches.results(batch.id)) {
    const it = byId.get(res.custom_id);
    if (!it) continue;
    if (res.result.type !== "succeeded") {
      report.failed++;
      continue;
    }
    const msg = res.result.message;
    const model = modelFor(it.req.stage);
    record(model, "batch", msg.usage);
    const text = msg.content.find((b) => b.type === "text")?.text;
    if (msg.stop_reason !== "end_turn" || !text) {
      report.failed++;
      console.warn(`  batch ${res.custom_id} [${it.req.name}]: stop_reason=${msg.stop_reason}`);
      continue;
    }
    try {
      const value = formats.get(it.i)!.parse(text) as z.infer<S>;
      await put(`claude-${it.req.name}`, cacheKey(model, it.req), value);
      got.set(it.i, value);
      report.succeeded++;
    } catch (e) {
      report.failed++;
      console.warn(`  batch ${res.custom_id} [${it.req.name}]: unparseable (${(e as Error).message.slice(0, 120)})`);
    }
  }
  return got;
}
