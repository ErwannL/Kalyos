import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "app", environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"] } },
      // Tests de la copie figée de @manga/series-memory (identiques à Manga) : Node pur, ils importent `../src/index.js` (résolu vers `.ts` par Vite).
      { test: { name: "series-memory", environment: "node", include: ["vendor/series-memory/test/**/*.test.ts"] } },
    ],
  },
});
