import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { defineConfig, type Plugin } from "vite";

// GitHub Pages serves a project site from /<repo>/. The deploy workflow sets
// VITE_BASE to that path; local dev and preview use "/".
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [serviceWorker()],
});

// Writes dist/sw.js from src/sw.js with the list of files to precache (the
// built bundle plus public/, minus public/data which is fetched network-first).
// The version is a hash of that list and the worker, so every deploy that
// changes the app ships a new worker and clears the old shell cache.
function serviceWorker(): Plugin {
  const publicDir = "public";
  const listPublic = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
      const full = join(dir, d.name);
      if (d.isDirectory()) return full === join(publicDir, "data") ? [] : listPublic(full);
      return d.name.startsWith(".") ? [] : [relative(publicDir, full).split(sep).join("/")];
    });

  return {
    name: "gigly-service-worker",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const template = readFileSync("src/sw.js", "utf8");
      const built = Object.keys(bundle).filter((f) => !f.endsWith(".map"));
      const pub = listPublic(publicDir);
      const files = [...new Set(["./", ...built.filter((f) => f !== "index.html"), ...pub])].sort();
      const hash = createHash("sha256");
      hash.update(template);
      for (const f of files) {
        hash.update(f);
        if (pub.includes(f)) hash.update(readFileSync(join(publicDir, f)));
      }
      const version = hash.digest("hex").slice(0, 12);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: template.replace('"__VERSION__"', JSON.stringify(version)).replace("__PRECACHE__", JSON.stringify(files)),
      });
    },
  };
}
