// Per-run cost report: Tavily calls and credits, Claude tokens and estimated
// dollars per model, batch outcome, guard results. Printed to the log and, in
// GitHub Actions, appended to the job summary ($GITHUB_STEP_SUMMARY).
import { appendFile } from "node:fs/promises";
import { cacheStats } from "./cache.ts";
import { batchReport, claudeUsage, costOf, modelFor } from "./claude.ts";
import { tavilyUsage } from "./tavily.ts";

export interface SummaryInput {
  metro: string;
  seconds: number;
  events?: { written: boolean; reason: string; previous: number; found: number; claudeCalls: number; failedCalls: number };
  artists?: { inScope: number; fresh: number; due: number; lookedUp: number; deferred: number; errors: number };
  prune?: { removed: number; kept: number; bytes: number };
}

const n = (x: number) => x.toLocaleString("en-US");
const usd = (x: number | null) => (x == null ? "?" : `$${x.toFixed(x < 1 ? 4 : 2)}`);

export function renderSummary(s: SummaryInput): string {
  const L: string[] = [];
  L.push(`## Gigly pipeline: ${s.metro}`, "");
  L.push(
    `Models: events \`${modelFor("events")}\`${process.env.EVENTS_BATCH === "1" ? " (batch)" : ""}, artists \`${modelFor("artists")}\`. Run time ${Math.round(s.seconds)}s.`,
    "",
  );

  if (s.events) {
    const e = s.events;
    L.push(
      e.written
        ? `**Events:** wrote ${n(e.found)} shows (previous file had ${n(e.previous)}). ${e.claudeCalls} extraction calls, ${e.failedCalls} failed.`
        : `**Events: NOT WRITTEN.** ${e.reason}. ${e.claudeCalls} extraction calls, ${e.failedCalls} failed.`,
    );
  }
  if (s.artists) {
    const a = s.artists;
    L.push(
      `**Artists:** ${a.inScope} in scope, ${a.fresh} fresh, ${a.due} due, looked up ${a.lookedUp}` +
        (a.deferred ? `, **${a.deferred} deferred by the cap**` : "") +
        (a.errors ? `, ${a.errors} errors` : "") +
        ".",
    );
  }
  L.push("");

  L.push("| Tavily | calls (billed) | credits | cache hits |", "|---|--:|--:|--:|");
  let tCalls = 0;
  let tCredits = 0;
  for (const [method, u] of Object.entries(tavilyUsage)) {
    tCalls += u.calls;
    tCredits += u.credits;
    L.push(`| ${method} | ${n(u.calls)} | ${n(u.credits)} | ${n(cacheStats[`tavily-${method}`]?.hits ?? 0)} |`);
  }
  L.push(`| **total** | **${n(tCalls)}** | **${n(tCredits)}** | |`, "");

  L.push("| Claude model | mode | calls | input tok | output tok | cache read | est. cost |", "|---|---|--:|--:|--:|--:|--:|");
  let total = 0;
  let unknown = false;
  for (const r of claudeUsage.values()) {
    const c = costOf(r);
    if (c == null) unknown = true;
    else total += c;
    L.push(`| ${r.model} | ${r.mode} | ${n(r.calls)} | ${n(r.input)} | ${n(r.output)} | ${n(r.cacheRead)} | ${usd(c)} |`);
  }
  if (!claudeUsage.size) L.push("| (no uncached calls) | | | | | | $0 |");
  L.push(`| **total** | | | | | | **${usd(total)}${unknown ? " + unpriced" : ""}** |`, "");
  const hits = Object.entries(cacheStats)
    .filter(([ns]) => ns.startsWith("claude-"))
    .map(([ns, v]) => `${ns.slice(7)} ${v.hits}`)
    .join(", ");
  if (hits) L.push(`Claude cache hits (free): ${hits}.`, "");

  for (const b of batchReport) {
    L.push(
      `Batch \`${b.id}\`: ${b.submitted} submitted, ${b.succeeded} ok, ${b.failed} failed, waited ${b.waitedSec}s` +
        (b.timedOut ? " (**timed out**: cancelled, rest ran direct)" : "") +
        ".",
    );
  }
  if (s.prune) {
    L.push(`Cache: pruned ${s.prune.removed} expired file(s), kept ${s.prune.kept} (${(s.prune.bytes / 1e6).toFixed(1)} MB).`);
  }
  return L.join("\n") + "\n";
}

export async function writeSummary(s: SummaryInput): Promise<void> {
  const md = renderSummary(s);
  console.log("\n" + md);
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) await appendFile(file, md);
}
