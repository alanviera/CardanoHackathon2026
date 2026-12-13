import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// The frontend lives INSIDE the off-chain component and imports GarantiaContract
// from ../../src directly (same component, no cross-component import). It reads
// a few PUBLIC env vars from the repo-root .env / .env.local (and an optional
// web-local override): PROVIDER, its endpoint credential (DEMETER_API_KEY /
// BLOCKFROST_PROJECT_ID / KOIOS_TOKEN), CARDANO_NETWORK and the CADENA flag that
// shows the real on-chain tab. Those are the only
// values injected — the secret MNEMONIC / ROLE_* vars in off-chain/.env are
// never read or bundled, and envPrefix is NOT widened. A provider credential is
// a public client-dApp value (preprod, free, rotatable), like any browser dApp.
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
      __PROVIDER__: JSON.stringify(pick("PROVIDER", "demeter")),
      __BLOCKFROST_PROJECT_ID__: JSON.stringify(pick("BLOCKFROST_PROJECT_ID")),
      __DEMETER_API_KEY__: JSON.stringify(pick("DEMETER_API_KEY")),
      __KOIOS_TOKEN__: JSON.stringify(pick("KOIOS_TOKEN")),
      __CARDANO_NETWORK__: JSON.stringify(pick("CARDANO_NETWORK", "preprod")),
      __CADENA__: JSON.stringify(pick("CADENA")),
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
      target: "es2022",
      // Two pages: the landing at / and the app at /app/.
      rollupOptions: {
        input: { landing: resolve(here, "index.html"), app: resolve(here, "app/index.html") },
      },
    },
    server: {
      port: 5173,
      // Allow the Tailscale MagicDNS host when the dev server is exposed via
      // `tailscale serve` for a shared demo. HMR off so the WS isn't proxied.
      allowedHosts: [".ts.net"],
      hmr: false,
    },
    preview: { port: 4173 },
  };
});
