import {
  applyParamsToScript,
  builtinByteString,
  BuiltTx,
  type Data,
  deserializeAddress,
  IFetcher,
  ISubmitter,
  mConStr,
  mConStr0,
  mConStr1,
  mint,
  mPubKeyAddress,
  mScriptAddress,
  mTuple,
  NetworkInput,
  output,
  outputReference,
  referenceInput,
  resolveScriptHash,
  spend,
  stringToHex,
  TxBuilder,
  TxWallet,
  UTxO,
  validity,
} from "@meshsdk/core";

import { bundledBlueprint } from "./blueprint.generated.js";

// Core, framework-agnostic bindings for the `garantia` contract — a prefinanced
// contractual-guarantee agreement, gated by the contracts-library Settings
// protocol (beta). No Node-only dependencies (no `fs`), so it is safe to import
// in a browser frontend as well as a backend. The on-chain blueprint is bundled
// in at build time from ../blueprint/plutus.json (see scripts/bundle-blueprint.mjs).
//
// `garantia` is ONE validator exposing both a `mint` (the state NFT policy) and
// a `spend` (the lifecycle) purpose. Both share the same parameters and compiled
// code, so the state NFT's policy id equals the script address's credential.
// V1 builds two lifecycle transactions:
//   • fund — mints the one-shot state NFT and locks the exact principal at the
//     script address with a FUNDED datum (validated by the mint policy).
//   • expireUnclaimed — after `claim_deadline` with no pending claim, returns
//     the full principal to `refund_address` and burns the state NFT (REFUNDED).

/** Plutus language version the on-chain validators are compiled to. */
export const LANGUAGE_VERSION = "V3" as const;

/** The asset name of every agreement's state NFT (the policy makes it unique). */
export const STATE_TOKEN_NAME = "garantia-state";

/**
 * Shape of the CIP-57 blueprint produced by the on-chain `aiken build`. Only
 * the fields this library reads are named; the index signatures tolerate the
 * many other fields a real plutus.json carries (preamble, redeemer, datum, …).
 */
export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

/** The compiled `garantia` validator (one code for both mint and spend). */
export type GarantiaValidators = {
  garantia: string;
};

/** A reference to the seed UTxO that parameterises an agreement. */
export type SeedUtxo = {
  txHash: string;
  outputIndex: number;
};

/**
 * The Settings instance an agreement is gated by: the settings NFT (policy id +
 * hex token name) and the address of the UTxO holding it. See `settingsRefFor`
 * in ./settings.ts.
 */
export type SettingsRef = {
  policyId: string;
  tokenName: string;
  address: string;
};

/** A single asset, by policy id and hex asset name. ADA is both empty. */
export type AssetIdSpec = {
  policyId: string;
  assetName: string;
};

/** ADA as an `AssetIdSpec`: the empty policy id and empty asset name. */
export const ADA: AssetIdSpec = { policyId: "", assetName: "" };

/**
 * The public terms of an agreement — everything the on-chain `Datum` fixes at
 * funding. Amounts are in the asset's minimal units. No PII ever goes on chain.
 */
export type AgreementTerms = {
  version: number;
  /** Random agreement identifier (hex). */
  agreementId: string;
  /** Commitment to the off-chain terms both parties accepted (hex). */
  termsHash: string;
  /** Depositor (A) payment key hash (hex). */
  depositorCredential: string;
  /** Beneficiary (B) payment key hash (hex). */
  beneficiaryCredential: string;
  /** Where a refund to the depositor is paid (bech32). */
  refundAddress: string;
  /** Where a payout to the beneficiary is paid (bech32). */
  payoutAddress: string;
  /** The single asset the principal is denominated in. */
  asset: AssetIdSpec;
  /** The locked principal, in `asset`'s minimal units. */
  principalUnits: bigint;
  /** The three distinct certifier key hashes (hex). */
  oracleKeys: [string, string, string];
  /** The pre-accepted arbiter key hash (hex). */
  arbiterKey: string;
  /** Deadline to refund unclaimed principal (POSIX ms). */
  dueAt: number;
  /** Deadline for the beneficiary to file a claim (POSIX ms). */
  claimDeadline: number;
  /** Window for the depositor to challenge a pending claim (POSIX ms). */
  challengePeriod: number;
  /** Deadline for the arbiter to resolve a dispute (POSIX ms). */
  resolutionDeadline: number;
  /** Commitment to the private evidence bundle (hex), empty at funding. */
  evidenceCommitment?: string;
};

/**
 * The parameterised script, policy id and script address for one agreement.
 * Pure: no wallet or network access, safe to call from a frontend.
 */
export type AgreementScripts = {
  garantiaScript: string;
  /** The script hash = the state NFT policy id = the script address credential. */
  policyId: string;
  scriptAddress: string;
  /** The full asset unit (policy id + hex asset name) of the state NFT. */
  stateNftUnit: string;
};

/** A funded agreement: its seed, scripts and the terms locked in the datum. */
export type Agreement = AgreementScripts & {
  seedUtxo: SeedUtxo;
  terms: AgreementTerms;
};

// Aiken prefixes validator titles with their module name, e.g.
// "garantia.garantia.mint". We match on the "<validator>.<purpose>" suffix so
// the lookup is independent of the module (file) name.
export function findValidator(blueprint: Blueprint, suffix: string): string {
  const validator = blueprint.validators.find(
    (v) => v.title === suffix || v.title.endsWith(`.${suffix}`),
  );
  if (!validator) {
    const known = blueprint.validators.map((v) => v.title).join(", ");
    throw new Error(
      `Validator "${suffix}" not found in blueprint. Available: ${known}`,
    );
  }
  return validator.compiledCode;
}

/** Pull the `garantia` validator out of a blueprint (mint and spend share it). */
export function getGarantiaValidators(blueprint: Blueprint): GarantiaValidators {
  return { garantia: findValidator(blueprint, "garantia.mint") };
}

/** The blueprint inlined at build time, or null if none was bundled. */
export { bundledBlueprint };

/** Whether a blueprint was bundled into this build. */
export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

/**
 * The garantia validator bundled at build time. Throws if none was bundled —
 * build the on-chain component and run the off-chain `just build`.
 */
export function getBundledValidators(): GarantiaValidators {
  if (bundledBlueprint === null) {
    throw new Error(
      "No blueprint was bundled into this build. Build the on-chain component " +
        "(its `just build` writes ../blueprint/plutus.json), then run the " +
        "off-chain `just build`.",
    );
  }
  return getGarantiaValidators(bundledBlueprint);
}

/**
 * Where the contracts read the chain and send transactions. Every Mesh provider
 * (BlockfrostProvider, YaciProvider, ...) is both. Give a MeshWallet the same
 * provider object: its UTxO reads are cached for 10 s, and a submit clears it.
 */
export type GarantiaProvider = IFetcher & ISubmitter;

/** The UTxO holding the settings NFT, or undefined if it isn't on chain. */
export async function findSettingsUtxo(
  fetcher: IFetcher,
  settings: SettingsRef,
): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(
    settings.address,
    settings.policyId + settings.tokenName,
  );
  return utxos.find((u) => u.output.plutusData !== undefined);
}

/** The Plutus data for a Cardano `Address`, with its optional stake credential. */
function addressData(bech32: string): Data {
  const { pubKeyHash, scriptHash, stakeCredentialHash } = deserializeAddress(bech32);
  const stake = stakeCredentialHash === "" ? undefined : stakeCredentialHash;
  if (scriptHash !== "") return mScriptAddress(scriptHash, stake);
  if (pubKeyHash !== "") return mPubKeyAddress(pubKeyHash, stake);
  throw new Error(`Address ${bech32} has no payment credential`);
}

/**
 * The FUNDED `Datum` as Mesh Plutus data — all 21 fields, in the Aiken field
 * order. In Mesh's `Data`, a byte string is a plain hex string and an integer a
 * plain number/bigint; nested records use `mConStr`, tuples `mTuple`.
 */
export function fundedDatumData(terms: AgreementTerms): Data {
  return mConStr0([
    terms.version,
    terms.agreementId,
    terms.termsHash,
    terms.depositorCredential,
    terms.beneficiaryCredential,
    addressData(terms.refundAddress),
    addressData(terms.payoutAddress),
    mConStr0([terms.asset.policyId, terms.asset.assetName]),
    terms.principalUnits,
    mTuple(terms.oracleKeys[0], terms.oracleKeys[1], terms.oracleKeys[2]),
    2, // threshold
    terms.arbiterKey,
    terms.dueAt,
    terms.claimDeadline,
    terms.challengePeriod,
    terms.resolutionDeadline,
    mConStr0([]), // state = Funded
    0, // claim_amount
    terms.evidenceCommitment ?? "",
    "", // claim_nonce
    0, // claim_at
  ]);
}

// Redeemers. StateMintAction: MintState = 0, BurnState = 1. Redeemer:
// MutualSettle = 0 … ExpireUnclaimed = 5, ExpireDispute = 6.
const MINT_STATE = mConStr0([]);
const BURN_STATE = mConStr1([]);
const EXPIRE_UNCLAIMED = mConStr(5, []);

export type GarantiaContractInput = {
  /** Reads chain state (UTxOs, protocol parameters, cost models) and submits. */
  provider: GarantiaProvider;
  /**
   * The network transactions are built for: "preview", "preprod", "mainnet",
   * or a devnet's `customNetwork(...)`. Every address is checked against it.
   */
  network: NetworkInput;
  /** The wallet that pays, gets the change, and signs. */
  wallet: TxWallet;
  /** The Settings instance that can pause releases. */
  settings: SettingsRef;
};

export class GarantiaContract {
  private readonly provider: GarantiaProvider;
  private readonly wallet: TxWallet;
  private readonly settings: SettingsRef;
  private readonly builder: TxBuilder;
  private readonly garantiaCompiledCode: string;

  constructor(input: GarantiaContractInput) {
    this.provider = input.provider;
    this.wallet = input.wallet;
    this.settings = input.settings;
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.garantiaCompiledCode = getBundledValidators().garantia;
  }

  /**
   * Apply the (seed UTxO, settings policy, settings token name) parameters, so
   * the state NFT is one-shot and the agreement is gated by this Settings
   * instance. Pure: safe to call from a frontend to preview an address.
   */
  getScripts(seedUtxo: SeedUtxo): AgreementScripts {
    const garantiaScript = applyParamsToScript(
      this.garantiaCompiledCode,
      [
        outputReference(seedUtxo.txHash, seedUtxo.outputIndex),
        builtinByteString(this.settings.policyId),
        builtinByteString(this.settings.tokenName),
      ],
      "JSON",
    );
    const policyId = resolveScriptHash(garantiaScript, LANGUAGE_VERSION);
    return {
      garantiaScript,
      policyId,
      scriptAddress: this.builder.scriptAddress({
        code: garantiaScript,
        version: LANGUAGE_VERSION,
      }),
      stateNftUnit: policyId + stringToHex(STATE_TOKEN_NAME),
    };
  }

  /**
   * Build the transaction that FUNDS an agreement: it spends a wallet UTxO as
   * the one-shot seed, mints the single state NFT, and locks the exact
   * `principalUnits` of `asset` at the script address with a FUNDED datum.
   * `terms` must carry the final addresses and deadlines; its `asset` and
   * `principalUnits` decide what is locked. Returns the built, UNSIGNED
   * transaction and the agreement handle to pass to `expireUnclaimed`.
   */
  fund = async (
    terms: AgreementTerms,
  ): Promise<{ built: BuiltTx; agreement: Agreement }> => {
    const { utxos } = await this.builder.readPayer(this.wallet);
    const seed = utxos[0];
    if (seed === undefined) throw new Error("No UTxOs found in wallet");
    const seedUtxo = { txHash: seed.txHash, outputIndex: seed.outputIndex };
    const scripts = this.getScripts(seedUtxo);
    const stateNameHex = stringToHex(STATE_TOKEN_NAME);

    // The value locked at the script address: the exact principal plus the
    // state NFT. For ADA the principal IS the lovelace; for a native asset the
    // output also carries the token (Mesh adds the min-ada lovelace on top).
    const lockedValue =
      terms.asset.policyId === "" && terms.asset.assetName === ""
        ? { lovelace: terms.principalUnits, [scripts.stateNftUnit]: 1n }
        : {
            [terms.asset.policyId + terms.asset.assetName]: terms.principalUnits,
            [scripts.stateNftUnit]: 1n,
          };

    const built = await this.builder.build(
      [
        spend.pubKey({ utxo: seed, label: "seed" }),
        mint.plutus({
          script: { code: scripts.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: MINT_STATE },
          assets: { [stateNameHex]: 1n },
        }),
        output({
          address: scripts.scriptAddress,
          value: lockedValue,
          datum: { type: "inline", data: fundedDatumData(terms) },
          label: "agreement",
        }),
      ],
      { payer: this.wallet },
    );
    return { built, agreement: { ...scripts, seedUtxo, terms } };
  };

  /**
   * Build the transaction that EXPIRES an unclaimed agreement: after
   * `claim_deadline` and with no pending claim, it burns the state NFT and
   * returns the full principal to `refund_address` (REFUNDED). The validity
   * interval starts strictly after `claim_deadline`, which is how the validator
   * reads time (never a frontend clock). Returns the built, UNSIGNED transaction.
   */
  expireUnclaimed = async (agreement: Agreement): Promise<BuiltTx> => {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. ` +
          "Launch the Settings instance first (`just settings-init`).",
      );
    }
    const stateUtxo = await this.getStateUtxo(agreement);
    if (stateUtxo === undefined) {
      throw new Error("No funded state UTxO found at the agreement's script address.");
    }
    const stateNameHex = stringToHex(STATE_TOKEN_NAME);
    const { asset, principalUnits, refundAddress } = agreement.terms;

    const refundValue =
      asset.policyId === "" && asset.assetName === ""
        ? { lovelace: principalUnits }
        : { [asset.policyId + asset.assetName]: principalUnits };

    return this.builder.build(
      [
        spend.plutus({
          utxo: stateUtxo,
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: EXPIRE_UNCLAIMED },
          label: "agreement",
        }),
        mint.plutus({
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: BURN_STATE },
          assets: { [stateNameHex]: -1n },
        }),
        output({ address: refundAddress, value: refundValue, label: "refund" }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        // The validator requires the whole interval to be strictly after the
        // deadline, so the lower bound is `claim_deadline + 1` (ms → slot).
        validity({ from: agreement.terms.claimDeadline + 1 }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * Find the funded state UTxO for an agreement: the output at its script
   * address that carries the state NFT and an inline datum.
   */
  getStateUtxo = async (agreement: Agreement): Promise<UTxO | undefined> => {
    const utxos = await this.provider.fetchAddressUTxOs(
      agreement.scriptAddress,
      agreement.stateNftUnit,
    );
    return utxos.find((u) => u.output.plutusData !== undefined);
  };
}
