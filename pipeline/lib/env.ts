import { config } from "dotenv";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

// .env is gitignored, so a git worktree has none: fall back to the main
// checkout's .env. In CI, keys come from the environment instead.
function findEnvFile(): string | undefined {
  if (process.env.MAIN_ENV_PATH) return process.env.MAIN_ENV_PATH;
  const local = path.join(ROOT, ".env");
  if (existsSync(local)) return local;
  try {
    const common = execSync("git rev-parse --path-format=absolute --git-common-dir", {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const main = path.join(path.dirname(common), ".env");
    if (existsSync(main)) return main;
  } catch {
    // not a git checkout
  }
  return undefined;
}

const envFile = findEnvFile();
if (envFile) config({ path: envFile, quiet: true });

export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set. Add it to .env (see .env.example).`);
  return v;
}
