/// <reference types="vite/client" />

// Build-time values injected by vite.config.ts `define`. Only these two PUBLIC
// vars are exposed to the bundle; the secret MNEMONIC / ROLE_* vars are not.
declare const __BLOCKFROST_PROJECT_ID__: string;
declare const __CARDANO_NETWORK__: string;
declare const __CADENA__: string;
