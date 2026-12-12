import { resolveScriptHash } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  ADA,
  type AgreementTerms,
  bundledBlueprint,
  claimPendingDatumData,
  findValidator,
  fundedDatumData,
  GarantiaContract,
  getBundledValidators,
  hasBundledBlueprint,
  LANGUAGE_VERSION,
  type SettingsRef,
  STATE_TOKEN_NAME,
} from "./contract.js";
import { settingsRefFor } from "./settings.js";

// The blueprint is bundled before tests run (the npm "pretest" hook calls
// scripts/bundle-blueprint.mjs), so these run only once the on-chain component
// has been built. They need no wallet or network — script parameterisation,
// address derivation and datum encoding are pure.
const bundled = hasBundledBlueprint();

const SEED_UTXO = {
  txHash: "0000000000000000000000000000000000000000000000000000000000000000",
  outputIndex: 0,
};

const VKH = "00000000000000000000000000000000000000000000000000000000";

function settingsRef(outputIndex: number): SettingsRef {
  return settingsRefFor(
    { seedUtxo: { ...SEED_UTXO, outputIndex }, authKeyHash: VKH, applyDelay: 0 },
    0,
  );
}

function offlineContract(settings: SettingsRef): GarantiaContract {
  return new GarantiaContract({
    // Pure derivation does not touch these; cast for the offline test.
    provider: undefined as never,
    wallet: undefined as never,
    network: "preview",
    settings,
  });
}

const sampleTerms = (): AgreementTerms => ({
  version: 1,
  agreementId: "deadbeef",
  termsHash: "",
  depositorCredential: VKH,
  beneficiaryCredential: VKH,
  // An enterprise addr_test address (no stake) for the pure encoding test.
  refundAddress:
    "addr_test1vqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqd9tg5t",
  payoutAddress:
    "addr_test1vqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqd9tg5t",
  asset: ADA,
  principalUnits: 10_000_000n,
  oracleKeys: [VKH, VKH, VKH],
  arbiterKey: VKH,
  dueAt: 0,
  claimDeadline: 1_700_000_000_000,
  challengePeriod: 0,
  resolutionDeadline: 0,
});

describe("Garantia off-chain", () => {
  it.runIf(bundled)("bundles the garantia validator from the blueprint", () => {
    const { garantia } = getBundledValidators();
    expect(garantia.length).toBeGreaterThan(0);
  });

  it.runIf(bundled)("mint and spend share one compiled validator", () => {
    const bp = bundledBlueprint!;
    // Same code → same script hash → the state NFT policy id IS the script
    // address credential, which is what lets the spend recognise its own state.
    expect(findValidator(bp, "garantia.mint")).toBe(findValidator(bp, "garantia.spend"));
  });

  it.runIf(bundled)(
    "derives a policy id and script address, and the policy id is the script hash",
    () => {
      const scripts = offlineContract(settingsRef(0)).getScripts(SEED_UTXO);

      expect(scripts.policyId).toMatch(/^[0-9a-f]{56}$/);
      expect(scripts.scriptAddress.startsWith("addr_test")).toBe(true);
      // The policy id equals the hash of the parameterised script.
      expect(scripts.policyId).toBe(
        resolveScriptHash(scripts.garantiaScript, LANGUAGE_VERSION),
      );
      // The state NFT unit is the policy id + the hex of the state token name.
      const hex = Buffer.from(STATE_TOKEN_NAME, "utf8").toString("hex");
      expect(scripts.stateNftUnit).toBe(scripts.policyId + hex);
    },
  );

  it.runIf(bundled)("binds the script address to the Settings instance", () => {
    const a = offlineContract(settingsRef(0)).getScripts(SEED_UTXO);
    const b = offlineContract(settingsRef(1)).getScripts(SEED_UTXO);
    // Settings is a script parameter, so a different instance changes the hash.
    expect(b.policyId).not.toBe(a.policyId);
    expect(b.scriptAddress).not.toBe(a.scriptAddress);
  });

  it.runIf(bundled)("binds the agreement to its one-shot seed UTxO", () => {
    const a = offlineContract(settingsRef(0)).getScripts(SEED_UTXO);
    const b = offlineContract(settingsRef(0)).getScripts({ ...SEED_UTXO, outputIndex: 1 });
    expect(b.policyId).not.toBe(a.policyId);
  });

  it("encodes a FUNDED datum as a 21-field constructor", () => {
    const data = fundedDatumData(sampleTerms()) as { alternative: number; fields: unknown[] };
    expect(data.alternative).toBe(0);
    expect(data.fields).toHaveLength(21);
    // Field 16 (zero-based) is `state`, which must be Funded = Constr 0 [].
    const state = data.fields[16] as { alternative: number; fields: unknown[] };
    expect(state).toEqual({ alternative: 0, fields: [] });
  });

  it("encodes a CLAIM_PENDING datum: state = Constr 1 [] and the recorded claim", () => {
    const terms = sampleTerms();
    const claim = {
      claimAmount: 4_000_000n,
      evidenceCommitment: "abcd",
      claimNonce: "beef",
      claimAt: 1_699_999_000_000,
    };
    const data = claimPendingDatumData(terms, claim) as {
      alternative: number;
      fields: unknown[];
    };
    expect(data.alternative).toBe(0);
    expect(data.fields).toHaveLength(21);
    // Field 16 = state = ClaimPending = Constr 1 [].
    expect(data.fields[16]).toEqual({ alternative: 1, fields: [] });
    // Fields 17–20 are the recorded claim: amount, evidence, nonce, claim_at.
    expect(data.fields[17]).toBe(4_000_000n);
    expect(data.fields[18]).toBe("abcd");
    expect(data.fields[19]).toBe("beef");
    expect(data.fields[20]).toBe(1_699_999_000_000);
    // The immutable parameters (fields 0–15) match the FUNDED encoding exactly,
    // so the FileClaim transition preserves every one of them.
    const funded = fundedDatumData(terms) as { fields: unknown[] };
    expect(data.fields.slice(0, 16)).toEqual(funded.fields.slice(0, 16));
  });
});
