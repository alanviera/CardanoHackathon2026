import { existsSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { deserializeAddress, MeshWallet, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";
import type { BuiltTx, UTxO } from "@meshsdk/core";

import {
  ADA,
  type AgreementTerms,
  GarantiaContract,
  hasBundledBlueprint,
} from "./contract.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings, ProtocolSettings } from "./settings.js";

// End-to-end integration test against a real local devnet (Yaci DevKit):
// launch a Settings instance, FUND an agreement (locking the exact principal
// and minting the state NFT), advance the chain past the claim deadline, then
// ExpireUnclaimed to refund the depositor and burn the NFT (REFUNDED). It is
// gated so it runs ONLY when a devnet is available and the blueprint is built:
//
//   • INDEXER_URL — written to ../.env by `just -f devnet/Justfile dev`, or
//     exported by the devnet component's ephemeral `just test`.
//   • a bundled blueprint — produced by the on-chain `just build`.
//
// Otherwise it skips, so `just test` stays green with no devnet. This file ends
// in `.test.ts`, so it is excluded from the library build (tsconfig).

for (const path of ["../.env", ".env.local", ".env"]) {
  if (existsSync(path)) loadDotenv({ path, override: false });
}

const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();

// When set (by the end-to-end CI smoke test), a skip is a failure — but only
// once a devnet is actually live (INDEXER_URL set).
const requireDevnet = (process.env.CARDANO_INIT_REQUIRE_DEVNET ?? "").trim() !== "";

if (requireDevnet && indexerUrl !== "" && !hasBundledBlueprint()) {
  describe("Garantia on a Yaci devnet", () => {
    it("must run under CARDANO_INIT_REQUIRE_DEVNET (devnet is live)", () => {
      throw new Error(
        "Devnet is live but no bundled blueprint — build the on-chain component first.",
      );
    });
  });
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function signAndSubmit(built: BuiltTx): Promise<string> {
  await built.sign();
  await built.submit();
  return built.txHash;
}

async function poll<T>(
  fn: () => Promise<T>,
  ok: (v: T) => boolean,
  tries = 60,
  ms = 1000,
): Promise<T> {
  let last!: T;
  for (let i = 0; i < tries; i++) {
    last = await fn();
    if (ok(last)) return last;
    await wait(ms);
  }
  throw new Error("timed out waiting for the devnet to reach the expected state");
}

function lovelaceOf(utxo: UTxO): bigint {
  const entry = utxo.output.amount.find((a) => a.unit === "lovelace" || a.unit === "");
  return entry ? BigInt(entry.quantity) : 0n;
}

const PRINCIPAL = 10_000_000n;

(canRun ? describe : describe.skip)("Garantia on a Yaci devnet", () => {
  it("funds an agreement, then refunds the depositor after the claim deadline", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);

    const brewed = MeshWallet.brew();
    const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
    const wallet = new MeshWallet({
      networkId: 0,
      fetcher: provider,
      submitter: provider,
      key: { type: "mnemonic", words },
    });
    await wallet.init();
    const address = await wallet.getChangeAddress();

    // A SEPARATE depositor wallet whose address is the agreement's
    // `refund_address`. It starts empty and never signs — Fund has no
    // depositor-signature check in V1 and ExpireUnclaimed is permissionless —
    // so after the refund it holds exactly the principal and nothing else. That
    // is what makes the refund assertion non-vacuous: were the refund output
    // dropped, the principal would land in the PAYER's change, not here.
    const depositorBrew = MeshWallet.brew();
    const depositorWords = Array.isArray(depositorBrew)
      ? depositorBrew
      : String(depositorBrew).split(" ");
    const depositor = new MeshWallet({
      networkId: 0,
      fetcher: provider,
      submitter: provider,
      key: { type: "mnemonic", words: depositorWords },
    });
    await depositor.init();
    const refundAddress = await depositor.getChangeAddress();
    const { pubKeyHash: depositorPkh } = deserializeAddress(refundAddress);

    // Fund the PAYER from the faucet: a small UTxO usable as collateral + large
    // ones to spend. NOTE: Yaci's topup amount is in ADA, not lovelace.
    await provider.addressTopup(address, "10"); // collateral
    await provider.addressTopup(address, "10000");
    await provider.addressTopup(address, "10000");
    await poll(
      () => provider.fetchAddressUTxOs(address),
      (utxos) => utxos.length >= 3,
    );

    const network = await resolveNetwork(
      {
        network: "preview",
        networkId: 0,
        provider: { kind: "yaci", url: indexerUrl, adminUrl },
        mnemonic: words,
      },
      provider,
    );
    const settingsInput = { provider, wallet, network };

    // Launch the Settings instance, unpaused.
    const launch = await launchSettings({ ...settingsInput, applyDelay: 0 });
    await waitForTx(provider, await signAndSubmit(launch.built));
    const settings = new ProtocolSettings({ ...settingsInput, deployment: launch.deployment });
    expect(await settings.read()).toEqual({ paused: false, pending: null });

    const contract = new GarantiaContract({ provider, network, wallet, settings: settings.ref });

    // FUND: lock exactly PRINCIPAL lovelace with a claim deadline ~30s out.
    const now = await chainTime(provider);
    const claimDeadline = now + 30_000;
    const { pubKeyHash } = deserializeAddress(address);
    const terms: AgreementTerms = {
      version: 1,
      agreementId: "a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0a0",
      termsHash: "",
      depositorCredential: depositorPkh,
      beneficiaryCredential: pubKeyHash,
      refundAddress, // the separate depositor wallet, initially empty
      payoutAddress: address,
      asset: ADA,
      principalUnits: PRINCIPAL,
      oracleKeys: [pubKeyHash, pubKeyHash, pubKeyHash],
      arbiterKey: pubKeyHash,
      dueAt: claimDeadline,
      claimDeadline,
      challengePeriod: 0,
      resolutionDeadline: 0,
    };

    const { built: fundTx, agreement } = await contract.fund(terms);
    const fundHash = await signAndSubmit(fundTx);
    await waitForTx(provider, fundHash);
    console.log(`fund tx:   ${fundHash}`);

    // The state UTxO sits at the script address with the principal + the NFT.
    const state = await poll(
      () => contract.getStateUtxo(agreement),
      (u) => u !== undefined,
    );
    expect(state, "the fund tx should produce the state UTxO").toBeDefined();
    expect(lovelaceOf(state!)).toBe(PRINCIPAL);

    // Advance past the claim deadline (+ a slot of margin), then EXPIRE.
    // The PAYER triggers and pays for the refund — not the depositor — which
    // also shows the refund is permissionless.
    await waitUntil(provider, claimDeadline + 2_000);
    const expireTx = await contract.expireUnclaimed(agreement);
    const expireHash = await signAndSubmit(expireTx);
    await waitForTx(provider, expireHash, refundAddress);
    console.log(`expire tx: ${expireHash}`);
    expect(expireHash).toMatch(/^[0-9a-f]{64}$/);

    // REFUNDED: the state UTxO is gone (the NFT was burned and spent)…
    expect(await contract.getStateUtxo(agreement)).toBeUndefined();
    // …and the depositor's (initially empty) address now holds exactly the
    // principal and nothing else — no change, no leaked state NFT.
    const refundUtxos = await provider.fetchAddressUTxOs(refundAddress);
    expect(refundUtxos).toHaveLength(1);
    expect(refundUtxos[0]!.input.txHash).toBe(expireHash);
    expect(lovelaceOf(refundUtxos[0]!)).toBe(PRINCIPAL);
    expect(refundUtxos[0]!.output.amount).toHaveLength(1); // lovelace only
  }, 600_000);
});
