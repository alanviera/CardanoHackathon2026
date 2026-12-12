use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use cardano/address.{Address}
use cardano/assets.{AssetName, PolicyId, from_asset}
use cardano/transaction.{OutputReference, Transaction, placeholder}
use helpers.{
  mock_input, mock_output_reference, test_policy_id, test_settings_policy,
  test_settings_token_name, test_token_name,
}
use protocol_settings

// Skeleton of the `garantia` protocol: a prefinanced contractual-guarantee
// agreement. The depositor (A) locks the principal (a single asset, fixed
// amount) at this validator's address, and disbursement happens by SPENDING
// that UTxO under the validator's rules — never by an application key
// (ADR 0001). This V0 ships the data types, the one-shot state-NFT minting
// policy (ADR 0003) and the Settings reference-input read (ADR 0006). The
// lifecycle spend logic lands in later tickets; the spend branch here is a
// minimal, fail-closed placeholder that still honours the pause switch.
//
// `garantia` is ONE validator exposing both a `mint` and a `spend` purpose:
// the state NFT's policy id is therefore the script's own hash, so later
// tickets can recognise the authentic state through the spent input's own
// script credential without an extra policy-id parameter.

// ------------------------------- DATA TYPES -----------------------------------
// ------------------------------------------------------------------------------

/// A single asset, identified by policy id + asset name. ADA is both empty
/// (empty policy id, empty asset name). Keeping both parts closes the attack
/// of paying with a same-named token under a different policy id.
pub type AssetId {
  policy_id: PolicyId,
  asset_name: AssetName,
}

/// The lifecycle state of an agreement (see GLOSSARY: Estados del acuerdo).
pub type State {
  /// Principal locked, parameters fixed; the agreement is live.
  Funded
  /// A claim with 2/3 quorum is waiting out the challenge window.
  ClaimPending
  /// The depositor challenged; ordinary payout is blocked.
  Disputed
  /// Terminal: principal paid to the beneficiary.
  Paid
  /// Terminal: principal returned to the depositor.
  Refunded
}

/// The public parameters of an agreement. No PII ever lands here; amounts are
/// integers in the asset's minimal units (ADR 0005). Addresses and credentials
/// are fixed at creation and never change.
pub type Datum {
  /// Terms/version counter.
  version: Int,
  /// Random agreement identifier.
  agreement_id: ByteArray,
  /// Commitment to the off-chain terms both parties accepted.
  terms_hash: ByteArray,
  /// Depositor (A) signing key hash.
  depositor_credential: VerificationKeyHash,
  /// Beneficiary (B) signing key hash.
  beneficiary_credential: VerificationKeyHash,
  /// Where a refund to the depositor is paid.
  refund_address: Address,
  /// Where a payout to the beneficiary is paid.
  payout_address: Address,
  /// The single asset the principal is denominated in.
  asset_id: AssetId,
  /// The locked principal, in `asset_id`'s minimal units.
  principal_units: Int,
  /// The three certifier keys (distinct). 2/3 quorum attests a claim (ADR 0002).
  oracle_keys: (VerificationKeyHash, VerificationKeyHash, VerificationKeyHash),
  /// Quorum threshold (2).
  threshold: Int,
  /// The pre-accepted arbiter key.
  arbiter_key: VerificationKeyHash,
  /// Deadline to refund unclaimed principal to the depositor.
  due_at: Int,
  /// Deadline for the beneficiary to file a claim.
  claim_deadline: Int,
  /// Window for the depositor to challenge a pending claim.
  challenge_period: Int,
  /// Deadline for the arbiter to resolve a dispute.
  resolution_deadline: Int,
  /// Current lifecycle state.
  state: State,
  /// Amount claimed by the beneficiary (0 until a claim is filed).
  claim_amount: Int,
  /// Commitment to the private evidence bundle (never PII on-chain).
  evidence_commitment: ByteArray,
  /// Per-claim random nonce; binds a claim to one agreement (anti-replay).
  claim_nonce: ByteArray,
  /// When the claim was filed.
  claim_at: Int,
}

/// Lifecycle actions the spending validator will enforce in later tickets.
/// Initialisation (`Fund`) is validated by the state-NFT minting policy, not
/// by the spend, so it is not a redeemer here.
pub type Redeemer {
  MutualSettle
  FileClaim
  Challenge
  FinalizeClaim
  ResolveDispute
  ExpireUnclaimed
  ExpireDispute
}

/// Redeemer for the state-NFT minting policy: mint the single state token when
/// funding, burn it at a terminal state.
pub type StateMintAction {
  MintState
  BurnState
}

// -------------------------------- VALIDATOR -----------------------------------
// ------------------------------------------------------------------------------

/// `garantia` guards one agreement. It is parameterised by:
/// - `utxo_ref`: the UTxO that must be spent when minting the state NFT, which
///   makes that mint one-shot and the state token unique (ADR 0003).
/// - `settings_policy` / `settings_token_name`: the contracts-library Settings
///   instance this agreement is gated by (ADR 0006).
validator garantia(
  utxo_ref: OutputReference,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) {
  /// One-shot state-NFT policy. Minting requires the parameterised UTxO to be
  /// spent and exactly one token of this policy to be minted; since that UTxO
  /// can only ever be spent once, the state token is unique.
  mint(rdmr: StateMintAction, policy_id: PolicyId, tx: Transaction) {
    let Transaction { inputs, mint, .. } = tx
    // Exactly one token of this policy is minted/burned in this transaction.
    expect [Pair(_asset_name, amount)] =
      mint
        |> assets.tokens(policy_id)
        |> dict.to_pairs()
    when rdmr is {
      MintState -> {
        // The parameterised UTxO must be among the spent inputs.
        expect Some(_input) =
          list.find(inputs, fn(input) { input.output_reference == utxo_ref })
        amount == 1
      }
      BurnState -> amount == -1
    }
  }

  /// Minimal, fail-closed spend placeholder. It reads the Settings UTxO as a
  /// reference input (ADR 0006) so the datum/redeemer types land in the
  /// blueprint, but implements NO lifecycle transition yet — every action is
  /// rejected. Later tickets fill in each branch. The settings read also keeps
  /// the pause switch wired: nothing can be released while paused.
  spend(
    _datum: Option<Datum>,
    redeemer: Redeemer,
    _input: OutputReference,
    tx: Transaction,
  ) {
    let settings =
      protocol_settings.read(tx, settings_policy, settings_token_name)
    // No lifecycle logic yet: fail closed on every action.
    and {
      !settings.pause_protocol,
      when redeemer is {
        MutualSettle -> False
        FileClaim -> False
        Challenge -> False
        FinalizeClaim -> False
        ResolveDispute -> False
        ExpireUnclaimed -> False
        ExpireDispute -> False
      },
    }
  }

  else(_) {
    fail
  }
}

// --------------------------------- TESTS --------------------------------------
// ------------------------------------------------------------------------------

test success_state_mint() {
  let utxo_ref = mock_output_reference(0)
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(utxo_ref)],
      mint: from_asset(test_policy_id, test_token_name, 1),
    }
  garantia.mint(
    utxo_ref,
    test_settings_policy,
    test_settings_token_name,
    MintState,
    test_policy_id,
    tx,
  )
}

test fail_state_mint_with_wrong_amount() fail {
  let utxo_ref = mock_output_reference(0)
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(utxo_ref)],
      mint: from_asset(test_policy_id, test_token_name, 2),
    }
  garantia.mint(
    utxo_ref,
    test_settings_policy,
    test_settings_token_name,
    MintState,
    test_policy_id,
    tx,
  )
}

test fail_state_mint_without_param_utxo() fail {
  let utxo_ref = mock_output_reference(0)
  let tx =
    Transaction {
      ..placeholder,
      inputs: [mock_input(mock_output_reference(1))],
      mint: from_asset(test_policy_id, test_token_name, 1),
    }
  garantia.mint(
    utxo_ref,
    test_settings_policy,
    test_settings_token_name,
    MintState,
    test_policy_id,
    tx,
  )
}
