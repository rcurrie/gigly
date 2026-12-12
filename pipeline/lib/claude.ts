import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { requireEnv } from "./env.ts";
import { cached } from "./cache.ts";

// Set the base URL explicitly: shells launched from Claude Code can carry an
// ANTHROPIC_BASE_URL meant for Claude Code itself, which this pipeline must not use.
export const claude = new Anthropic({
  apiKey: requireEnv("ANTHROPIC_API_KEY"),
  baseURL: process.env.PIPELINE_ANTHROPIC_BASE_URL ?? "https://api.anthropic.com",
});

export const MODEL = process.env.PIPELINE_MODEL || "claude-haiku-5-5";

// Server-side refusal fallback exists for the Opus/Sonnet/Fable lines, not Haiku.
const SUPPORTS_FALLBACKS = !MODEL.startsWith("claude-haiku");

type Effort = "low" | "medium" | "high";

/**
 * One structured-output call: returns data matching `schema`, or throws.
 * Cached by (system, user, schema name) so re-runs don't re-bill identical prompts.
 */
export async function structured<S extends z.ZodType>(opts: {
  name: string; // cache namespace + label in errors, e.g. "events" or "artist-identity"
  schema: S;
  system: string;
  user: string;
  effort?: Effort;
  ttlHours?: number;
}): Promise<z.infer<S>> {
  const { name, schema, system, user, effort = "low", ttlHours = 24 * 7 } = opts;
  return cached(`claude-${name}`, { MODEL, system, user, effort }, ttlHours, async () => {
    const response = await claude.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // Server-side fallback: if a safety classifier declines, the API retries on
      // a fallback model inside the same call (only on models that support it).
      ...(SUPPORTS_FALLBACKS
        ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
        : {}),
      output_config: { effort, format: betaZodOutputFormat(schema) },
      system,
      messages: [{ role: "user", content: user }],
    });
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
  });
}
