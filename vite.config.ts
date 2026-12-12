import { defineConfig } from "vite";

// GitHub Pages serves a project site from /<repo>/. The deploy workflow sets
// VITE_BASE to that path; local dev and preview use "/".
export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
});
