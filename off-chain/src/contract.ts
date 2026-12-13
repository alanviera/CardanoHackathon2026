import {
  applyParamsToScript,
  builtinByteString,
  BuiltTx,
  type Data,
  deserializeAddress,
  guard,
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
 * Minimum ADA principal (lovelace). When the principal IS ada, the state output's
 * lovelace must EXACTLY equal `principal_units` (the mint and every continuing
 * output enforce it), so Mesh cannot top it up — the principal itself must cover
 * the ledger min-UTxO of an output carrying the state NFT AND the 21-field inline
 * `Datum` (two addresses, six key hashes, three 32-byte hashes, four ints). On
 * preprod (`coinsPerUTxOByte = 4310`) that datum alone is ~450-500 bytes, so the
 * real floor is ≈3.2 ₳ for FUNDED and ≈3.5 ₳ for the larger CLAIM_PENDING output
 * (evidence/nonce/claim fields populated). A principal under the CLAIM_PENDING
 * floor could fund yet never be claimed. 5 ₳ is a safe margin over both; prefer a
 * native-asset principal (its min-ADA is added separately and is unaffected).
 */
export const MIN_ADA_PRINCIPAL_LOVELACE = 5_000_000n;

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
  /**
   * Duration (ms) of the depositor's challenge window, measured AFTER
   * `claimDeadline`. The window is `[claimDeadline, claimDeadline +
   * challengePeriod]`; FinalizeClaim is allowed only once it is over. Both
   * anchors are immutable, so a claim cannot shorten it.
   */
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

/** The mutable part of a `Datum`: the lifecycle state and the recorded claim. */
type DatumState = {
  state: Data;
  claimAmount: bigint | number;
  evidenceCommitment: string;
  claimNonce: string;
  claimAt: bigint | number;
};

/**
 * An agreement `Datum` as Mesh Plutus data — all 21 fields, in the Aiken field
 * order. The immutable parameters come from `terms`; `claim` carries the
 * lifecycle state and claim fields. In Mesh's `Data`, a byte string is a plain
 * hex string and an integer a plain number/bigint; nested records use `mConStr`,
 * tuples `mTuple`.
 */
function agreementDatumData(terms: AgreementTerms, claim: DatumState): Data {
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
    claim.state,
    claim.claimAmount,
    claim.evidenceCommitment,
    claim.claimNonce,
    claim.claimAt,
  ]);
}

/** State constructors: `State` is an enum, so each variant is `Constr n []`. */
const STATE_FUNDED = mConStr0([]);
const STATE_CLAIM_PENDING = mConStr1([]);
const STATE_DISPUTED = mConStr(2, []);

/** The FUNDED `Datum` as Mesh Plutus data (claim fields empty). */
export function fundedDatumData(terms: AgreementTerms): Data {
  return agreementDatumData(terms, {
    state: STATE_FUNDED,
    claimAmount: 0,
    evidenceCommitment: terms.evidenceCommitment ?? "",
    claimNonce: "",
    claimAt: 0,
  });
}

/** The attested claim recorded in a CLAIM_PENDING agreement. */
export type ClaimRecord = {
  /** The amount claimed, in the asset's minimal units. */
  claimAmount: bigint;
  /** Commitment to the private evidence bundle (hex). */
  evidenceCommitment: string;
  /** Per-claim random nonce (hex), binding the claim to this agreement. */
  claimNonce: string;
  /**
   * Audit stamp of when the claim was filed (POSIX ms), recorded in the datum
   * and bounded on-chain to `[0, claimDeadline]`. It is NOT the money-relevant
   * clock: the filing cutoff and the challenge window are both anchored to the
   * immutable `claimDeadline`. `fileClaim` also uses it as the transaction's
   * validity upper bound, so pass a value a slot or two below `claimDeadline`.
   */
  claimAt: number;
};

/**
 * The CLAIM_PENDING `Datum` as Mesh Plutus data: the funded terms with the
 * attested claim recorded. Mirrors what the validator's FileClaim transition
 * requires the continuing output to carry.
 */
export function claimPendingDatumData(
  terms: AgreementTerms,
  claim: ClaimRecord,
): Data {
  return agreementDatumData(terms, {
    state: STATE_CLAIM_PENDING,
    claimAmount: claim.claimAmount,
    evidenceCommitment: claim.evidenceCommitment,
    claimNonce: claim.claimNonce,
    claimAt: claim.claimAt,
  });
}

/**
 * The DISPUTED `Datum` as Mesh Plutus data: the CLAIM_PENDING datum with ONLY
 * `state` flipped to DISPUTED. The recorded claim (amount, evidence, nonce,
 * claim_at) is preserved — the validator's Challenge transition requires the
 * continuing output to equal the input datum with just the state changed.
 */
export function disputedDatumData(
  terms: AgreementTerms,
  claim: ClaimRecord,
): Data {
  return agreementDatumData(terms, {
    state: STATE_DISPUTED,
    claimAmount: claim.claimAmount,
    evidenceCommitment: claim.evidenceCommitment,
    claimNonce: claim.claimNonce,
    claimAt: claim.claimAt,
  });
}

// Redeemers. StateMintAction: MintState = 0, BurnState = 1. Redeemer:
// MutualSettle = 0, FileClaim = 1, Challenge = 2, FinalizeClaim = 3,
// ResolveDispute = 4, ExpireUnclaimed = 5, ExpireDispute = 6. FileClaim carries
// the attested claim (amount, evidence commitment, nonce) the certifiers co-sign;
// ResolveDispute carries the arbiter's `to_beneficiary` share of the split.
const MINT_STATE = mConStr0([]);
const BURN_STATE = mConStr1([]);
const CHALLENGE = mConStr(2, []);
const EXPIRE_UNCLAIMED = mConStr(5, []);
const EXPIRE_DISPUTE = mConStr(6, []);
const FINALIZE_CLAIM = mConStr(3, []);
const fileClaimRedeemer = (claim: ClaimRecord): Data =>
  mConStr(1, [claim.claimAmount, claim.evidenceCommitment, claim.claimNonce]);
// MutualSettle = constructor 0, carrying the beneficiary's share of the split.
const mutualSettleRedeemer = (toBeneficiary: bigint): Data =>
  mConStr(0, [toBeneficiary]);
// ResolveDispute = constructor 4, carrying the beneficiary's share of the split.
const resolveDisputeRedeemer = (toBeneficiary: bigint): Data =>
  mConStr(4, [toBeneficiary]);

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
    const isAda = terms.asset.policyId === "" && terms.asset.assetName === "";
    if (isAda && terms.principalUnits < MIN_ADA_PRINCIPAL_LOVELACE) {
      throw new Error(
        `Un principal en ADA debe ser ≥ ${MIN_ADA_PRINCIPAL_LOVELACE / 1_000_000n} ₳: ` +
          "el UTxO de estado lleva el NFT y su lovelace ES el principal, así que por " +
          "debajo del mínimo del ledger (min-ADA) la financiación se rechaza. Usá ≥ 5 ₳ " +
          "o un token de prueba como principal.",
      );
    }
    const lockedValue = isAda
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
   * Build the FILE CLAIM transaction: the beneficiary, before `claim_deadline`,
   * with a 2-of-3 certifier quorum co-signing, files a claim for
   * `claim.claimAmount`. FUNDED → CLAIM_PENDING: the state UTxO continues with
   * the state NFT and the untouched principal, recording the attested claim.
   *
   * The built transaction REQUIRES the beneficiary and two of the three
   * `oracleKeys` (`oracleIndices`, default the first two) as signers — the
   * attestation IS the transaction body they co-sign (ADR 0002). Those wallets
   * must sign the returned tx before it is submitted:
   *   `await built.sign({ signers: [beneficiaryWallet, oracle1, oracle2] });`
   *   `await built.sign();` // the payer
   * `claim.claimAt` is both the recorded filing stamp and the transaction's
   * validity upper bound. Because that bound is exclusive and lands up to one
   * slot past `claimAt`, pass a value a slot or two below `claimDeadline` (the
   * validator requires the whole interval to end at or before `claimDeadline`).
   * Returns the built, UNSIGNED transaction.
   */
  fileClaim = async (
    agreement: Agreement,
    claim: ClaimRecord,
    oracleIndices: [number, number] = [0, 1],
  ): Promise<BuiltTx> => {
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
    const { asset, principalUnits } = agreement.terms;

    // The continuing output keeps the EXACT principal plus the state NFT.
    const lockedValue =
      asset.policyId === "" && asset.assetName === ""
        ? { lovelace: principalUnits, [agreement.stateNftUnit]: 1n }
        : {
            [asset.policyId + asset.assetName]: principalUnits,
            [agreement.stateNftUnit]: 1n,
          };

    const [i, j] = oracleIndices;
    return this.builder.build(
      [
        spend.plutus({
          utxo: stateUtxo,
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: fileClaimRedeemer(claim) },
          label: "agreement",
        }),
        output({
          address: agreement.scriptAddress,
          value: lockedValue,
          datum: { type: "inline", data: claimPendingDatumData(agreement.terms, claim) },
          label: "agreement",
        }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        // The beneficiary and 2 of 3 certifiers must sign (seen in extra_signatories).
        guard.pubKey({ keyHash: agreement.terms.beneficiaryCredential }),
        guard.pubKey({ keyHash: agreement.terms.oracleKeys[i] }),
        guard.pubKey({ keyHash: agreement.terms.oracleKeys[j] }),
        // Filed at or before the deadline; the upper bound is the recorded claim_at.
        validity({ until: claim.claimAt }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * Build the FINALIZE CLAIM transaction: once the challenge window is over
   * (ends at `claimDeadline + challengePeriod`) and the claim was not disputed,
   * pay `claim.claimAmount` to `payout_address`, the remainder to
   * `refund_address`, and burn the state NFT (PAID, terminal). The validity
   * interval starts strictly after the challenge window ends, which is how the
   * validator reads time (never a frontend clock). Returns the built, UNSIGNED
   * transaction.
   */
  finalizeClaim = async (
    agreement: Agreement,
    claim: { claimAmount: bigint },
  ): Promise<BuiltTx> => {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. ` +
          "Launch the Settings instance first (`just settings-init`).",
      );
    }
    const stateUtxo = await this.getStateUtxo(agreement);
    if (stateUtxo === undefined) {
      throw new Error("No claim-pending state UTxO found at the agreement's script address.");
    }
    const { asset, principalUnits, payoutAddress, refundAddress, claimDeadline, challengePeriod } =
      agreement.terms;
    const stateNameHex = stringToHex(STATE_TOKEN_NAME);

    const isAda = asset.policyId === "" && asset.assetName === "";
    const valueOf = (amount: bigint) =>
      isAda ? { lovelace: amount } : { [asset.policyId + asset.assetName]: amount };
    const refundAmount = principalUnits - claim.claimAmount;

    // Pay the beneficiary the claim and the depositor the remainder. Skip a
    // zero-value output (a boundary claim of 0 or the whole principal).
    return this.builder.build(
      [
        spend.plutus({
          utxo: stateUtxo,
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: FINALIZE_CLAIM },
          label: "agreement",
        }),
        mint.plutus({
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: BURN_STATE },
          assets: { [stateNameHex]: -1n },
        }),
        ...(claim.claimAmount > 0n
          ? [output({ address: payoutAddress, value: valueOf(claim.claimAmount), label: "payout" })]
          : []),
        ...(refundAmount > 0n
          ? [output({ address: refundAddress, value: valueOf(refundAmount), label: "refund" })]
          : []),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        // The challenge window must be over: start strictly after
        // claimDeadline + challengePeriod (both immutable agreement parameters).
        validity({ from: claimDeadline + challengePeriod + 1 }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * Build the MUTUAL SETTLE transaction: A and B close the agreement of their
   * own accord with a split both co-sign. `toBeneficiary` of the principal goes
   * to `payout_address` (B), the remainder to `refund_address` (A) — together
   * EXACTLY the principal, no skim and no inflation. Burns the state NFT
   * (terminal). Allowed from a live state (FUNDED or CLAIM_PENDING), never from
   * a terminal one.
   *
   * The built transaction REQUIRES both the depositor (A) and the beneficiary
   * (B) as signers — the split is theirs alone, with no third party and no
   * application key (ADR 0001). Both wallets must sign the returned tx before it
   * is submitted:
   *   await built.sign({ signers: [beneficiaryWallet, depositorWallet] });
   *   await built.sign(); // the payer
   * `toBeneficiary` is in the asset's minimal units and must be in
   * `[0, principalUnits]`. A zero-value share skips its output (a 0-to-B full
   * refund, or a full payout to B). Returns the built, UNSIGNED transaction.
   */
  mutualSettle = async (
    agreement: Agreement,
    toBeneficiary: bigint,
  ): Promise<BuiltTx> => {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. ` +
          "Launch the Settings instance first (`just settings-init`).",
      );
    }
    const stateUtxo = await this.getStateUtxo(agreement);
    if (stateUtxo === undefined) {
      throw new Error("No live state UTxO found at the agreement's script address.");
    }
    const { asset, principalUnits, payoutAddress, refundAddress, depositorCredential, beneficiaryCredential } =
      agreement.terms;
    const stateNameHex = stringToHex(STATE_TOKEN_NAME);

    const isAda = asset.policyId === "" && asset.assetName === "";
    const valueOf = (amount: bigint) =>
      isAda ? { lovelace: amount } : { [asset.policyId + asset.assetName]: amount };
    const toDepositor = principalUnits - toBeneficiary;

    // Pay the beneficiary its share and the depositor the remainder, burning the
    // state NFT. Skip a zero-value output (a 0-to-B full refund, or a full
    // payout to B). No validity interval: mutual settlement has no deadline.
    return this.builder.build(
      [
        spend.plutus({
          utxo: stateUtxo,
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: mutualSettleRedeemer(toBeneficiary) },
          label: "agreement",
        }),
        mint.plutus({
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: BURN_STATE },
          assets: { [stateNameHex]: -1n },
        }),
        ...(toBeneficiary > 0n
          ? [output({ address: payoutAddress, value: valueOf(toBeneficiary), label: "payout" })]
          : []),
        ...(toDepositor > 0n
          ? [output({ address: refundAddress, value: valueOf(toDepositor), label: "refund" })]
          : []),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        // Both A and B must sign (seen in extra_signatories).
        guard.pubKey({ keyHash: depositorCredential }),
        guard.pubKey({ keyHash: beneficiaryCredential }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * Build the CHALLENGE transaction: the depositor (A) disputes a pending claim
   * within the challenge window. A CONTINUING-OUTPUT transition (like
   * `fileClaim`), never a payout: CLAIM_PENDING → DISPUTED, the state NFT and the
   * untouched principal continue at the script address, and ONLY the datum's
   * state flips. This blocks the ordinary payout (`finalizeClaim`) and hands the
   * decision to the arbiter.
   *
   * No funds move, so on-chain this transition is NOT gated by the pause flag,
   * but the Settings reference input is still required (`protocol_settings.read`
   * runs for every spend branch), so it is included here too.
   *
   * `claim` must be the SAME attested claim recorded by `fileClaim` (amount,
   * evidence commitment, nonce and `claimAt`): the validator requires the
   * continuing datum to equal the input datum with only the state changed, so
   * any mismatch is rejected. The built transaction REQUIRES the depositor as a
   * signer — that wallet must sign the returned tx before it is submitted:
   *   await built.sign({ signers: [depositorWallet] });
   *   await built.sign(); // the payer
   * `until` is the transaction's validity upper bound (POSIX ms); the whole
   * interval must end at or before the window end `claimDeadline +
   * challengePeriod`. Because Mesh's exclusive `invalid_hereafter` can land up to
   * one slot past the value passed, the default keeps a ~2 s margin below the
   * window end (slot-floored), the same guidance as `fileClaim`. Returns the
   * built, UNSIGNED transaction.
   */
  challenge = async (
    agreement: Agreement,
    claim: ClaimRecord,
    until: number = Math.floor(
      (agreement.terms.claimDeadline + agreement.terms.challengePeriod - 2_000) / 1000,
    ) * 1000,
  ): Promise<BuiltTx> => {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. ` +
          "Launch the Settings instance first (`just settings-init`).",
      );
    }
    const stateUtxo = await this.getStateUtxo(agreement);
    if (stateUtxo === undefined) {
      throw new Error("No claim-pending state UTxO found at the agreement's script address.");
    }
    const { asset, principalUnits } = agreement.terms;

    // The continuing output keeps the EXACT principal plus the state NFT.
    const lockedValue =
      asset.policyId === "" && asset.assetName === ""
        ? { lovelace: principalUnits, [agreement.stateNftUnit]: 1n }
        : {
            [asset.policyId + asset.assetName]: principalUnits,
            [agreement.stateNftUnit]: 1n,
          };

    return this.builder.build(
      [
        spend.plutus({
          utxo: stateUtxo,
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: CHALLENGE },
          label: "agreement",
        }),
        output({
          address: agreement.scriptAddress,
          value: lockedValue,
          datum: { type: "inline", data: disputedDatumData(agreement.terms, claim) },
          label: "agreement",
        }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        // The depositor authorises their own challenge (seen in extra_signatories).
        guard.pubKey({ keyHash: agreement.terms.depositorCredential }),
        // Within the challenge window: the whole interval ends at or before the
        // window end (both anchors are immutable agreement parameters).
        validity({ until }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * Build the RESOLVE DISPUTE transaction: the pre-accepted arbiter settles a
   * dispute with a bounded split — `toBeneficiary` of the principal to
   * `payout_address` (B), the remainder to `refund_address` (A), together
   * EXACTLY the principal — and burns the state NFT (PAID, terminal). Like
   * `mutualSettle`, but authorised by the arbiter's signature (ADR 0002), not by
   * A+B, and only while the dispute is live and before `resolutionDeadline`.
   *
   * The built transaction REQUIRES the arbiter as a signer — that wallet must
   * sign the returned tx before it is submitted:
   *   await built.sign({ signers: [arbiterWallet] });
   *   await built.sign(); // the payer
   * `toBeneficiary` is in the asset's minimal units and must be in
   * `[0, principalUnits]`; a zero-value share skips its output. `until` is the
   * transaction's validity upper bound (POSIX ms); the whole interval must end
   * at or before `resolutionDeadline`. Because Mesh's exclusive
   * `invalid_hereafter` can land up to one slot past the value passed, the
   * default keeps a ~2 s margin below the deadline (slot-floored). Returns the
   * built, UNSIGNED transaction.
   */
  resolveDispute = async (
    agreement: Agreement,
    toBeneficiary: bigint,
    until: number = Math.floor((agreement.terms.resolutionDeadline - 2_000) / 1000) * 1000,
  ): Promise<BuiltTx> => {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. ` +
          "Launch the Settings instance first (`just settings-init`).",
      );
    }
    const stateUtxo = await this.getStateUtxo(agreement);
    if (stateUtxo === undefined) {
      throw new Error("No disputed state UTxO found at the agreement's script address.");
    }
    const { asset, principalUnits, payoutAddress, refundAddress, arbiterKey } =
      agreement.terms;
    const stateNameHex = stringToHex(STATE_TOKEN_NAME);

    const isAda = asset.policyId === "" && asset.assetName === "";
    const valueOf = (amount: bigint) =>
      isAda ? { lovelace: amount } : { [asset.policyId + asset.assetName]: amount };
    const toDepositor = principalUnits - toBeneficiary;

    // Pay the beneficiary its share and the depositor the remainder, burning the
    // state NFT. Skip a zero-value output (a full award to either party).
    return this.builder.build(
      [
        spend.plutus({
          utxo: stateUtxo,
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: resolveDisputeRedeemer(toBeneficiary) },
          label: "agreement",
        }),
        mint.plutus({
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: BURN_STATE },
          assets: { [stateNameHex]: -1n },
        }),
        ...(toBeneficiary > 0n
          ? [output({ address: payoutAddress, value: valueOf(toBeneficiary), label: "payout" })]
          : []),
        ...(toDepositor > 0n
          ? [output({ address: refundAddress, value: valueOf(toDepositor), label: "refund" })]
          : []),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        // The pre-accepted arbiter authorises the resolution (ADR 0002).
        guard.pubKey({ keyHash: arbiterKey }),
        // Before the resolution deadline (the deadline instant still counts).
        validity({ until }),
      ],
      { payer: this.wallet },
    );
  };

  /**
   * Build the EXPIRE DISPUTE transaction: the arbiter failed to resolve before
   * `resolutionDeadline` (ADR 0004), so return the FULL principal to
   * `refund_address` and burn the state NFT (REFUNDED, terminal). Mirrors
   * `expireUnclaimed`, but from a DISPUTED agreement and timed against the
   * resolution deadline. Permissionless: the validity interval starts strictly
   * after `resolutionDeadline`, which is how the validator reads time. Returns
   * the built, UNSIGNED transaction.
   */
  expireDispute = async (agreement: Agreement): Promise<BuiltTx> => {
    const settingsUtxo = await findSettingsUtxo(this.provider, this.settings);
    if (settingsUtxo === undefined) {
      throw new Error(
        `Settings UTxO not found at ${this.settings.address}. ` +
          "Launch the Settings instance first (`just settings-init`).",
      );
    }
    const stateUtxo = await this.getStateUtxo(agreement);
    if (stateUtxo === undefined) {
      throw new Error("No disputed state UTxO found at the agreement's script address.");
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
          redeemer: { data: EXPIRE_DISPUTE },
          label: "agreement",
        }),
        mint.plutus({
          script: { code: agreement.garantiaScript, version: LANGUAGE_VERSION },
          redeemer: { data: BURN_STATE },
          assets: { [stateNameHex]: -1n },
        }),
        output({ address: refundAddress, value: refundValue, label: "refund" }),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        // The resolution deadline has passed: the lower bound is strictly after
        // it (ms → slot), so the whole interval is after `resolutionDeadline`.
        validity({ from: agreement.terms.resolutionDeadline + 1 }),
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
