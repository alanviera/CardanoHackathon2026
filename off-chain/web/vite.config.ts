import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// The frontend lives INSIDE the off-chain component and imports GarantiaContract
// from ../../src directly (same component, no cross-component import). It reads
// two PUBLIC env vars from the repo-root .env / .env.local (and an optional
// web-local override): BLOCKFROST_PROJECT_ID and CARDANO_NETWORK. Those are the
// only values injected — the secret MNEMONIC / ROLE_* vars in off-chain/.env are
// never read or bundled, and envPrefix is NOT widened.
const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..", "..");

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, repoRoot, "");
  const webEnv = loadEnv(mode, here, "");
  const pick = (key: string, fallback = "") => webEnv[key] ?? rootEnv[key] ?? fallback;

  return {
    root: here,
    plugins: [
      react(),
      // MeshJS expects a few Node globals/builtins (Buffer, global, process).
      nodePolyfills({ globals: { Buffer: true, global: true, process: true } }),
    ],
    define: {
      __BLOCKFROST_PROJECT_ID__: JSON.stringify(pick("BLOCKFROST_PROJECT_ID")),
      __CARDANO_NETWORK__: JSON.stringify(pick("CARDANO_NETWORK", "preprod")),
    },
    build: { outDir: "dist", emptyOutDir: true, target: "es2022" },
    server: { port: 5173 },
    preview: { port: 4173 },
  };
});
