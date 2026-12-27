import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const alias = { "@": fileURLToPath(new URL("./src", import.meta.url)) };

export default defineConfig({
  test: {
    projects: [
      // Aucun essai ne joint le vrai GitHub : l'adresse par défaut est un port fermé, les essais fournissent leur propre `fetch`.
      { resolve: { alias }, test: { name: "app", environment: "jsdom", include: ["src/**/*.test.{ts,tsx}"], env: { GITHUB_API_URL: "http://127.0.0.1:9" } } },
      // Tests de la copie figée de @manga/series-memory (identiques à Manga) : Node pur, ils importent `../src/index.js` (résolu vers `.ts` par Vite).
      { test: { name: "series-memory", environment: "node", include: ["vendor/series-memory/test/**/*.test.ts"] } },
    ],
  },
});
