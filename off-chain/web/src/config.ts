// Frontend configuration, resolved at build time from the repo-root .env /
// .env.local (see vite.config.ts). Only PUBLIC values are injected: the chosen
// PROVIDER and its endpoint credential, plus CARDANO_NETWORK. The secret
// MNEMONIC / ROLE_* values in off-chain/.env are never read here or bundled.
//
// The real (CADENA=1) on-chain path needs a Cardano data provider that can both
// read the chain and EVALUATE Plutus scripts (the Fund mint + every spend).
// Default: Demeter — a Blockfrost-compatible endpoint, the hackathon's free
// provider, the SAME one the off-chain CLI uses (off-chain/src/node.ts). The
// legacy blockfrost.io and Koios are selectable alternatives. The guided demo
// (the default screen) is fully simulated and needs NO provider at all.
import {
  BlockfrostProvider,
  KoiosProvider,
  type NetworkInput,
} from "@meshsdk/core";

import {
  type SettingsDeployment,
  settingsRefFor,
} from "../../src/settings.js";
import {
  type GarantiaProvider,
  type SettingsRef,
} from "../../src/contract.js";

declare const __PROVIDER__: string;
declare const __BLOCKFROST_PROJECT_ID__: string;
declare const __DEMETER_API_KEY__: string;
declare const __KOIOS_TOKEN__: string;
declare const __CARDANO_NETWORK__: string;
declare const __CADENA__: string;

/** Shows the real on-chain tab next to the guided demo. Set CADENA=1 in the env. */
export const SHOW_CHAIN = ["1", "true", "si", "sí", "on"].includes(
  // A dev server started before the flag existed does not define it yet.
  (typeof __CADENA__ === "string" ? __CADENA__ : "").trim().toLowerCase(),
);

export const CARDANO_NETWORK = (__CARDANO_NETWORK__ || "preprod").toLowerCase();

/** The demo is delivered on preprod; flag anything else loudly in the UI. */
export const IS_PREPROD = CARDANO_NETWORK === "preprod";
export const NETWORK_ID: 0 | 1 = CARDANO_NETWORK === "mainnet" ? 1 : 0;
export const NETWORK: NetworkInput =
  CARDANO_NETWORK === "mainnet"
    ? "mainnet"
    : CARDANO_NETWORK === "preview"
      ? "preview"
      : "preprod";

/** Which provider backs the real on-chain path. Default: Demeter. */
export const PROVIDER = (__PROVIDER__ || "demeter").toLowerCase();

const BLOCKFROST_PROJECT_ID = __BLOCKFROST_PROJECT_ID__ || "";
const DEMETER_API_KEY = __DEMETER_API_KEY__ || "";
const KOIOS_TOKEN = __KOIOS_TOKEN__ || "";

const hasBlockfrost =
  !!BLOCKFROST_PROJECT_ID && !BLOCKFROST_PROJECT_ID.startsWith("preprodXXX");
const hasDemeter = !!DEMETER_API_KEY;
const hasKoios = !!KOIOS_TOKEN;

/** True when the selected provider has the credential it needs to reach preprod. */
export const HAS_PROVIDER_KEY =
  PROVIDER === "blockfrost"
    ? hasBlockfrost
    : PROVIDER === "koios"
      ? hasKoios
      : hasDemeter; // demeter (default)

/** A human label for the active provider, for the UI. */
export const PROVIDER_LABEL =
  PROVIDER === "blockfrost"
    ? "Blockfrost"
    : PROVIDER === "koios"
      ? "Koios"
      : "Demeter";

const demeterUrl = () =>
  `https://${DEMETER_API_KEY}.cardano-${CARDANO_NETWORK}.blockfrost-m1.demeter.run/api/v0`;

const koiosNetwork: "api" | "preview" | "preprod" =
  CARDANO_NETWORK === "mainnet"
    ? "api"
    : CARDANO_NETWORK === "preview"
      ? "preview"
      : "preprod";

/**
 * The data provider for the configured network. All three options implement the
 * fetch + submit + evaluate interfaces Mesh needs to build Plutus transactions.
 * Throws with guidance if the selected provider's credential is missing.
 */
export function createProvider(): GarantiaProvider {
  switch (PROVIDER) {
    case "blockfrost":
      if (!hasBlockfrost)
        throw new Error(
          "Falta BLOCKFROST_PROJECT_ID. Copiá .env.example a .env.local en la " +
            "raíz del repo y pegá tu project id de preprod (https://blockfrost.io).",
        );
      return new BlockfrostProvider(BLOCKFROST_PROJECT_ID);
    case "koios":
      if (!hasKoios)
        throw new Error(
          "Falta KOIOS_TOKEN. Conseguí un token gratuito en https://koios.rest y " +
            "pegalo en .env.local (PROVIDER=koios).",
        );
      return new KoiosProvider(koiosNetwork, KOIOS_TOKEN);
    case "demeter":
    default:
      if (!hasDemeter)
        throw new Error(
          "Falta DEMETER_API_KEY. Conseguí una clave gratuita de preprod en " +
            "https://demeter.run y pegala en .env.local (es la misma que usa el " +
            "off-chain). O cambiá PROVIDER a koios/blockfrost.",
        );
      return new BlockfrostProvider(demeterUrl());
  }
}

// The Settings instance (contracts-library pause flag) an agreement is gated
// by. It is produced off chain by `just settings-init`, which writes
// off-chain/settings.json. We load it optionally at build time: if it is
// absent (the common case before a deployment lands), the frontend degrades —
// funding still works (Fund does not read Settings), but the detail view says
// Settings is not deployed. import.meta.glob with eager tolerates a missing
// file without breaking the build.
const deployments = import.meta.glob<{ default: SettingsDeployment }>(
  "../../settings.json",
  { eager: true },
);

export function loadSettingsRef(): SettingsRef | null {
  const entry = Object.values(deployments)[0];
  if (!entry) return null;
  try {
    return settingsRefFor(entry.default, NETWORK_ID);
  } catch {
    return null;
  }
}
