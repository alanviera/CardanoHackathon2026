// Frontend configuration, resolved at build time from the repo-root .env /
// .env.local (see vite.config.ts). Only two PUBLIC values are injected:
// BLOCKFROST_PROJECT_ID and CARDANO_NETWORK. The secret MNEMONIC / ROLE_*
// values in off-chain/.env are never read here or bundled.
import { BlockfrostProvider, type NetworkInput } from "@meshsdk/core";

import {
  type SettingsDeployment,
  settingsRefFor,
} from "../../src/settings.js";
import { type SettingsRef } from "../../src/contract.js";

declare const __BLOCKFROST_PROJECT_ID__: string;
declare const __CARDANO_NETWORK__: string;

export const BLOCKFROST_PROJECT_ID = __BLOCKFROST_PROJECT_ID__;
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

export const HAS_BLOCKFROST_KEY =
  !!BLOCKFROST_PROJECT_ID && !BLOCKFROST_PROJECT_ID.startsWith("preprodXXX");

/**
 * A Blockfrost provider for the configured network. A project id (not a URL)
 * selects Mesh's hosted-Blockfrost mode; the network is inferred from the id's
 * prefix. Throws with guidance if no key was provided.
 */
export function createProvider(): BlockfrostProvider {
  if (!HAS_BLOCKFROST_KEY) {
    throw new Error(
      "Falta BLOCKFROST_PROJECT_ID. Copiá .env.example a .env.local en la raíz " +
        "del repo y pegá tu project id de preprod (https://blockfrost.io).",
    );
  }
  return new BlockfrostProvider(BLOCKFROST_PROJECT_ID);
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
