import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

import { deserializeAddress } from "@meshsdk/core";

import {
  ADA,
  type Agreement,
  type AgreementTerms,
  getBundledValidators,
  hasBundledBlueprint,
} from "./contract.js";
import {
  createGarantiaContractFromEnv,
  createWalletFromEnv,
  DEPLOYMENT_FILE,
  type GarantiaEnv,
  loadDeployment,
  loadEnv,
  resolveNetwork,
  saveDeployment,
  topupOnDevnet,
  waitForTx,
  waitUntil,
} from "./node.js";
import { chainTime, launchSettings } from "./settings.js";

// Runnable entry point for `just dev` / `npm start` and the Settings and
// garantia commands. It submits real transactions when the blueprint is bundled
// and the required environment variables are present, and degrades to guidance
// otherwise. The blueprint is bundled from ../blueprint/plutus.json before this
// runs (the npm "pre" hooks call scripts/bundle-blueprint.mjs).
//
//   npm start                                  # status: blueprint + env + settings
//   npx tsx src/cli.ts settings-init [delayMs] # launch the Settings instance
//   npx tsx src/cli.ts pause | unpause         # propose + apply the pause flag
//   npx tsx src/cli.ts fund <lovelace> [secs]  # fund an ADA agreement (claim deadline in secs)
//   npx tsx src/cli.ts expire                  # refund the funded agreement after its deadline

// Where `fund` persists the agreement so `expire` (a later run) can rebuild it.
// It names public chain data only (a seed UTxO and the public terms).
const AGREEMENT_FILE = "agreement.json";

type StoredAgreement = { seedUtxo: Agreement["seedUtxo"]; terms: AgreementTerms };

function saveAgreement(a: StoredAgreement): void {
  writeFileSync(AGREEMENT_FILE, `${JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2)}\n`);
}

function loadAgreement(): StoredAgreement | null {
  if (!existsSync(AGREEMENT_FILE)) return null;
  const raw = JSON.parse(readFileSync(AGREEMENT_FILE, "utf-8"));
  return { seedUtxo: raw.seedUtxo, terms: { ...raw.terms, principalUnits: BigInt(raw.terms.principalUnits) } };
}

async function printStatus(): Promise<void> {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled.");
    console.log(
      "Build the on-chain component first:  just -f ../on-chain/Justfile build",
    );
    return;
  }

  const { garantia } = getBundledValidators();
  console.log("Bundled on-chain blueprint:");
  console.log(`  garantia (mint + spend): ${garantia.length} hex chars`);
  console.log("");

  const env = loadEnv();
  if (!env.ok) {
    console.log("To submit transactions, set the following (see .env.example):");
    for (const key of env.missing) console.log(`  - ${key}`);
    return;
  }

  const deployment = loadDeployment();
  if (deployment === null) {
    console.log("Environment ready. No Settings instance yet; launch one with:");
    console.log("  npx tsx src/cli.ts settings-init");
    return;
  }
  const { settings } = await createGarantiaContractFromEnv({ env: env.env, deployment });
  try {
    const state = await settings.read();
    console.log(`Settings: pause_protocol = ${state.paused}`);
    if (state.pending) {
      const at = new Date(state.pending.applyAfter).toISOString();
      console.log(`  pending: pause_protocol = ${state.pending.paused} (apply after ${at})`);
    }
  } catch (err) {
    console.log(err instanceof Error ? err.message : String(err));
  }
}

function requireEnv(): GarantiaEnv {
  if (!hasBundledBlueprint()) {
    throw new Error(
      "No blueprint bundled. Build on-chain first: " +
        "just -f ../on-chain/Justfile build",
    );
  }
  const env = loadEnv();
  if (!env.ok) {
    throw new Error(
      `Missing required configuration: ${env.missing.join(", ")}. ` +
        "See .env.example.",
    );
  }
  return env.env;
}

async function connect() {
  const env = requireEnv();
  const deployment = loadDeployment();
  if (deployment === null) {
    throw new Error(
      `No Settings instance (${DEPLOYMENT_FILE} missing). Launch one first: ` +
        "npx tsx src/cli.ts settings-init",
    );
  }
  return createGarantiaContractFromEnv({ env, deployment });
}

async function settingsInit(applyDelay: number): Promise<void> {
  const env = requireEnv();
  const { wallet, provider } = await createWalletFromEnv(env);

  const address = await wallet.getChangeAddress();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);
  }

  const { built, deployment } = await launchSettings({
    provider,
    wallet,
    network: await resolveNetwork(env, provider),
    applyDelay,
  });
  await built.sign();
  await built.submit();
  const { txHash } = built;
  await waitForTx(provider, txHash, address);
  saveDeployment(deployment);

  console.log("Settings launched with pause_protocol = false.");
  console.log(`  tx: ${txHash}`);
  console.log(`  saved to ${DEPLOYMENT_FILE}; agreements are bound to it.`);
}

async function setPaused(paused: boolean): Promise<void> {
  const { settings, provider, wallet } = await connect();
  const address = await wallet.getChangeAddress();

  const state = await settings.read();
  if (state.paused === paused && state.pending === null) {
    console.log(`Already pause_protocol = ${paused}; nothing to do.`);
    return;
  }

  let applyAfter: number;
  if (state.pending?.paused === paused) {
    applyAfter = state.pending.applyAfter;
    console.log(`pause_protocol = ${paused} is already proposed; applying it.`);
  } else {
    const proposal = await settings.proposePaused(paused);
    await proposal.built.sign();
    await proposal.built.submit();
    const proposeTx = proposal.built.txHash;
    console.log(`Proposed pause_protocol = ${paused}.`);
    console.log(`  tx: ${proposeTx}`);
    await waitForTx(provider, proposeTx, address);
    applyAfter = proposal.applyAfter;
  }

  console.log(`Waiting until ${new Date(applyAfter).toISOString()} to apply it…`);
  await waitUntil(provider, applyAfter);

  const apply = await settings.apply();
  await apply.sign();
  await apply.submit();
  const applyTx = apply.txHash;
  await waitForTx(provider, applyTx, address);
  console.log(`Applied: pause_protocol = ${paused}.`);
  console.log(`  tx: ${applyTx}`);
}

async function fund(lovelace: string, seconds: number): Promise<void> {
  const { contract, wallet, provider } = await connect();

  const address = await wallet.getChangeAddress();
  if (await topupOnDevnet(provider, address, "10000")) {
    console.log(`Funded ${address.slice(0, 20)}… from the devnet faucet.`);
  }

  const { pubKeyHash } = deserializeAddress(address);
  const now = await chainTime(provider);
  const claimDeadline = now + seconds * 1000;
  // A single-party demo agreement: depositor, beneficiary, certifiers and
  // arbiter all map to the one wallet. In a real agreement these are distinct
  // parties who accept the terms before funding.
  const terms: AgreementTerms = {
    version: 1,
    agreementId: randomBytes(16).toString("hex"),
    termsHash: "",
    depositorCredential: pubKeyHash,
    beneficiaryCredential: pubKeyHash,
    refundAddress: address,
    payoutAddress: address,
    asset: ADA,
    principalUnits: BigInt(lovelace),
    oracleKeys: [pubKeyHash, pubKeyHash, pubKeyHash],
    arbiterKey: pubKeyHash,
    dueAt: claimDeadline,
    claimDeadline,
    challengePeriod: 0,
    resolutionDeadline: 0,
  };

  const { built, agreement } = await contract.fund(terms);
  await built.sign();
  await built.submit();
  const { txHash } = built;
  await waitForTx(provider, txHash, address);
  saveAgreement({ seedUtxo: agreement.seedUtxo, terms });

  console.log(`Agreement funded: ${lovelace} lovelace locked (REFUNDED after the deadline).`);
  console.log(`  tx: ${txHash}`);
  console.log(`  claim deadline: ${new Date(claimDeadline).toISOString()}`);
  console.log(`  saved to ${AGREEMENT_FILE}. Refund it with:  npx tsx src/cli.ts expire`);
}

async function expire(): Promise<void> {
  const { contract, provider, wallet } = await connect();
  const stored = loadAgreement();
  if (stored === null) {
    throw new Error(`No ${AGREEMENT_FILE} found. Fund an agreement first: npx tsx src/cli.ts fund <lovelace>`);
  }

  const agreement: Agreement = {
    ...contract.getScripts(stored.seedUtxo),
    seedUtxo: stored.seedUtxo,
    terms: stored.terms,
  };

  console.log(`Waiting until the claim deadline (${new Date(stored.terms.claimDeadline).toISOString()})…`);
  await waitUntil(provider, stored.terms.claimDeadline + 1000);

  const built = await contract.expireUnclaimed(agreement);
  await built.sign();
  await built.submit();
  const { txHash } = built;
  await waitForTx(provider, txHash, await wallet.getChangeAddress());

  console.log("Agreement expired; the full principal was refunded to the depositor.");
  console.log(`  tx: ${txHash}`);
}

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case undefined:
    case "status":
      await printStatus();
      break;
    case "settings-init": {
      const delay = Number(args[0] ?? "0");
      if (!Number.isSafeInteger(delay) || delay < 0) {
        throw new Error("usage: settings-init [applyDelayMs]");
      }
      await settingsInit(delay);
      break;
    }
    case "pause":
      await setPaused(true);
      break;
    case "unpause":
      await setPaused(false);
      break;
    case "fund": {
      if (args.length < 1) throw new Error("usage: fund <lovelace> [secondsUntilClaimDeadline]");
      const seconds = Number(args[1] ?? "120");
      if (!Number.isSafeInteger(seconds) || seconds < 0) {
        throw new Error("usage: fund <lovelace> [secondsUntilClaimDeadline]");
      }
      await fund(args[0]!, seconds);
      break;
    }
    case "expire":
      await expire();
      break;
    default:
      throw new Error(
        `Unknown command "${command}". ` +
          "Use: status | settings-init | pause | unpause | fund | expire",
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
