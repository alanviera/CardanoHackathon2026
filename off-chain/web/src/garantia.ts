// Glue between the UI and the reused off-chain GarantiaContract (imported from
// the same off-chain component's ../../src). Builds the FUNDED terms from the
// demo roles, wires a GarantiaContract to a Blockfrost provider + a CIP-30
// wallet, and reads an agreement's on-chain state. contract.ts is NOT edited
// here (another agent extends it); V6 uses only `fund`, `getScripts` and
// `getStateUtxo`. MutualSettle / FileClaim / Challenge / Finalize / Resolve /
// expire are TODO for V7 once contract.ts exports them.
import type { BuiltTx, TxWallet, UTxO } from "@meshsdk/core";

import {
  ADA,
  type Agreement,
  type AgreementTerms,
  GarantiaContract,
  type SeedUtxo,
  type SettingsRef,
} from "../../src/contract.js";
import { chainTime } from "../../src/settings.js";
import { createProvider, loadSettingsRef, NETWORK } from "./config.js";
import { decodeAgreementDatum, type DecodedDatum } from "./datum.js";
import { ROLES } from "./roles.js";

// Fund never reads Settings, and the detail view only reads the state UTxO, so
// a zero placeholder is safe when no Settings deployment is bundled. A real
// ref (off-chain/settings.json) is used when present. expireUnclaimed WOULD
// need the real ref — it is out of V6 scope.
const PLACEHOLDER_SETTINGS: SettingsRef = { policyId: "", tokenName: "", address: "" };

/** The Settings ref in effect, and whether it is a real deployment. */
export function settingsStatus(): { ref: SettingsRef; deployed: boolean } {
  const ref = loadSettingsRef();
  return ref ? { ref, deployed: true } : { ref: PLACEHOLDER_SETTINGS, deployed: false };
}

/** A read-only wallet stub: the builder only ever calls getChangeAddress on it. */
const READ_ONLY_WALLET: TxWallet = { getChangeAddress: async () => ROLES.A.address };

/**
 * A GarantiaContract bound to the configured network and provider. Pass the
 * connected CIP-30 wallet api to build/sign; omit it for read-only use (detail
 * view), which only derives the script address and reads the state UTxO.
 */
export function makeContract(wallet?: TxWallet): GarantiaContract {
  return new GarantiaContract({
    provider: createProvider(),
    network: NETWORK,
    wallet: wallet ?? READ_ONLY_WALLET,
    settings: settingsStatus().ref,
  });
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export type TermsForm = {
  /** Principal in whole ADA (converted to lovelace). */
  principalAda: number;
  /** Days from now until the claim deadline (also the refund due date). */
  claimDeadlineDays: number;
};

/**
 * Build the public FUNDED terms from the fixed demo roles and the form. A is
 * depositor + refund address, B is beneficiary + payout address, O1–O3 are the
 * three certifier keys and R is the arbiter. Deadlines are measured from the
 * CHAIN's clock (spec item 25), never the browser's. termsHash commits to the
 * canonical terms both parties accept.
 */
export async function buildTerms(form: TermsForm): Promise<AgreementTerms> {
  const provider = createProvider();
  const now = await chainTime(provider);
  const claimDeadline = now + Math.max(1, form.claimDeadlineDays) * 24 * 60 * 60 * 1000;
  const principalUnits = BigInt(Math.round(form.principalAda * 1_000_000));

  const base = {
    version: 1,
    agreementId: randomHex(16),
    depositorCredential: ROLES.A.paymentKeyHash,
    beneficiaryCredential: ROLES.B.paymentKeyHash,
    refundAddress: ROLES.A.address,
    payoutAddress: ROLES.B.address,
    asset: ADA,
    principalUnits,
    oracleKeys: [
      ROLES.O1.paymentKeyHash,
      ROLES.O2.paymentKeyHash,
      ROLES.O3.paymentKeyHash,
    ] as [string, string, string],
    arbiterKey: ROLES.R.paymentKeyHash,
    dueAt: claimDeadline,
    claimDeadline,
    challengePeriod: 0,
    resolutionDeadline: 0,
  };

  // The off-chain terms both parties accept; its hash is the on-chain commitment.
  const termsHash = await sha256Hex(
    JSON.stringify({ ...base, principalUnits: principalUnits.toString() }),
  );
  return { ...base, termsHash };
}

/** Rebuild the Agreement handle (scripts + terms) from its stored seed + terms. */
export function reconstructAgreement(
  contract: GarantiaContract,
  seedUtxo: SeedUtxo,
  terms: AgreementTerms,
): Agreement {
  return { ...contract.getScripts(seedUtxo), seedUtxo, terms };
}

/** The on-chain state of an agreement, decoded, or null if nothing is locked. */
export async function readAgreementState(
  contract: GarantiaContract,
  agreement: Agreement,
): Promise<{ utxo: UTxO; decoded: DecodedDatum } | null> {
  const utxo = await contract.getStateUtxo(agreement);
  if (!utxo || !utxo.output.plutusData) return null;
  return { utxo, decoded: decodeAgreementDatum(utxo.output.plutusData) };
}

export type FundResult = { built: BuiltTx; agreement: Agreement };
