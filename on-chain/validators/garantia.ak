use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{VerificationKeyHash}
use aiken/interval
use cardano/address.{Address, Script}
use cardano/assets.{
  AssetName, PolicyId, add, from_asset, from_lovelace, quantity_of, tokens, zero,
}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use helpers.{
  mock_input, mock_output_reference, test_arbiter, test_beneficiary,
  test_depositor, test_operator, test_oracle_1, test_oracle_2, test_oracle_3,
  test_other_policy_id, test_policy_id, test_settings_policy,
  test_settings_token_name, test_token_name, with_settings,
}
use protocol_settings

// The `garantia` protocol: a prefinanced contractual-guarantee agreement. The
// depositor (A) locks the principal (a single asset, fixed amount) at this
// validator's address, and disbursement happens by SPENDING that UTxO under
// the validator's rules — never by an application key (ADR 0001).
//
// This V1 implements the happy path:
//   • Fund — enforced by the MINT policy: mint exactly one state NFT, lock the
//     exact principal at the script address, and leave a FUNDED datum (ADR
//     0003/0005). Sending funds to the script address does NOT run the spend
//     validator, so initialisation is guarded here, not in `spend`.
//   • ExpireUnclaimed — a spend branch: after `claim_deadline` (checked via the
//     transaction validity interval, ADR / US 25), with no pending claim,
//     return the full principal to `refund_address` and burn the state NFT →
//     REFUNDED.
// The remaining lifecycle actions stay fail-closed until later tickets.
//
// `garantia` is ONE validator exposing both a `mint` and a `spend` purpose: the
// state NFT's policy id is therefore the script's own hash, so the spend side
// recognises the authentic state through the spent input's own script
// credential without an extra policy-id parameter.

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

/// Lifecycle actions the spending validator enforces. Initialisation (`Fund`)
/// is validated by the state-NFT minting policy, not by the spend, so it is not
/// a redeemer here.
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

// -------------------------------- HELPERS -------------------------------------
// ------------------------------------------------------------------------------

/// The quantity of `asset` held in a value. For ADA this is the lovelace, since
/// ADA is the empty policy id + empty asset name.
fn asset_quantity(value: assets.Assets, asset: AssetId) -> Int {
  quantity_of(value, asset.policy_id, asset.asset_name)
}

/// Is this output locked at the script's own address (payment credential is the
/// script hash, which equals the state-NFT policy id)?
fn is_own_script(output: Output, own_hash: PolicyId) -> Bool {
  output.address.payment_credential == Script(own_hash)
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
  /// One-shot state-NFT policy, and the FUND transition.
  ///
  /// Minting (`MintState`) enforces initialisation: the parameterised UTxO is
  /// spent (one-shot), exactly one token of this policy is minted, and there is
  /// exactly one output at this script's own address that carries that state
  /// NFT, a FUNDED datum, and the EXACT `principal_units` of `asset_id`
  /// (ADR 0003/0005). Since that UTxO can only ever be spent once, the state
  /// token is unique. Burning (`BurnState`) just requires a single token of
  /// this policy to be removed; the spend branch that burns decides when.
  mint(rdmr: StateMintAction, policy_id: PolicyId, tx: Transaction) {
    let Transaction { inputs, outputs, mint, .. } = tx
    // Exactly one token of this policy is minted/burned in this transaction.
    expect [Pair(asset_name, amount)] =
      mint
        |> tokens(policy_id)
        |> dict.to_pairs()
    when rdmr is {
      MintState -> {
        // The parameterised UTxO must be among the spent inputs (one-shot).
        expect Some(_input) =
          list.find(inputs, fn(input) { input.output_reference == utxo_ref })
        // Exactly one output is locked at this script's own address.
        expect [funded] =
          list.filter(outputs, fn(output) { is_own_script(output, policy_id) })
        // It carries this state NFT once, and a FUNDED datum.
        expect InlineDatum(raw_datum) = funded.datum
        expect datum: Datum = raw_datum
        and {
          amount == 1,
          quantity_of(funded.value, policy_id, asset_name) == 1,
          datum.state == Funded,
          datum.principal_units > 0,
          // The exact principal of `asset_id` is locked — no more, no less.
          asset_quantity(funded.value, datum.asset_id) == datum.principal_units,
        }
      }
      BurnState -> amount == -1
    }
  }

  /// Spend branch. Reads the Settings UTxO as a reference input (ADR 0006) so
  /// nothing is released while the protocol is paused. Only `ExpireUnclaimed`
  /// is implemented in V1; every other action stays fail-closed.
  spend(
    datum: Option<Datum>,
    redeemer: Redeemer,
    input_ref: OutputReference,
    tx: Transaction,
  ) {
    let settings =
      protocol_settings.read(tx, settings_policy, settings_token_name)
    when redeemer is {
      // ExpireUnclaimed: after `claim_deadline`, with no pending claim, return
      // the full principal to the depositor and burn the state NFT → REFUNDED.
      ExpireUnclaimed -> {
        expect Some(d) = datum
        // Find this very input, and read the script hash it is locked under:
        // that hash is the state NFT's policy id (mint and spend share it).
        expect Some(own_input) =
          list.find(tx.inputs, fn(input) { input.output_reference == input_ref })
        expect Script(own_hash) = own_input.output.address.payment_credential
        // One agreement per transaction (ADR 0003): exactly one script input.
        // Without this, a refund output could satisfy two agreements at once
        // (double satisfaction), and the other principal would leak.
        let script_inputs =
          list.filter(
            tx.inputs,
            fn(input) {
              when input.output.address.payment_credential is {
                Script(_) -> True
                _ -> False
              }
            },
          )
        // The spent input carries exactly this one state NFT, and it is burned.
        expect [Pair(held_name, 1)] =
          own_input.output.value |> tokens(own_hash) |> dict.to_pairs()
        expect [Pair(burned_name, -1)] =
          tx.mint |> tokens(own_hash) |> dict.to_pairs()
        // The full principal of `asset_id` goes back to `refund_address`.
        let refunded =
          list.foldl(
            tx.outputs,
            0,
            fn(output, acc) {
              if output.address == d.refund_address {
                acc + asset_quantity(output.value, d.asset_id)
              } else {
                acc
              }
            },
          )
        and {
          // Nothing is released while the protocol is paused (ADR 0006).
          !settings.pause_protocol,
          // No pending claim: the agreement must still be live.
          d.state == Funded,
          list.length(script_inputs) == 1,
          held_name == burned_name,
          // Time by the validity interval, not a frontend clock (US 25). The
          // whole interval must be strictly AFTER `claim_deadline`: the
          // deadline instant itself still belongs to the claim window, so a
          // later FileClaim (≤ claim_deadline) cannot overlap this branch.
          interval.is_entirely_after(tx.validity_range, d.claim_deadline),
          refunded >= d.principal_units,
        }
      }
      // Fail-closed: the rest of the lifecycle lands in later tickets.
      MutualSettle -> False
      FileClaim -> False
      Challenge -> False
      FinalizeClaim -> False
      ResolveDispute -> False
      ExpireDispute -> False
    }
  }

  else(_) {
    fail
  }
}

// --------------------------------- TESTS --------------------------------------
// ------------------------------------------------------------------------------

const state_nft_name: AssetName = "garantia-state"

const ada: AssetId = AssetId { policy_id: "", asset_name: "" }

const native: AssetId =
  AssetId { policy_id: test_token_name, asset_name: "principal" }

// The depositor's address — where `refund_address` points.
fn depositor_address() -> Address {
  address.from_verification_key(test_depositor)
}

/// A well-formed agreement datum. All fields are present and typed; the happy
/// path only reads `state`, `asset_id`, `principal_units`, `refund_address` and
/// `claim_deadline`, but the rest must round-trip through the blueprint.
fn mk_datum(
  state: State,
  asset: AssetId,
  principal: Int,
  claim_deadline: Int,
) -> Datum {
  Datum {
    version: 1,
    agreement_id: "agreement-0001",
    terms_hash: "terms",
    depositor_credential: test_depositor,
    beneficiary_credential: test_beneficiary,
    refund_address: depositor_address(),
    payout_address: address.from_verification_key(test_beneficiary),
    asset_id: asset,
    principal_units: principal,
    oracle_keys: (test_oracle_1, test_oracle_2, test_oracle_3),
    threshold: 2,
    arbiter_key: test_arbiter,
    due_at: 0,
    claim_deadline,
    challenge_period: 0,
    resolution_deadline: 0,
    state,
    claim_amount: 0,
    evidence_commitment: "",
    claim_nonce: "",
    claim_at: 0,
  }
}

// ---- Fund (mint policy) ------------------------------------------------------

/// A valid Fund transaction locking an ADA principal of `principal` and minting
/// `nft_amount` state tokens into the single script output (whose value carries
/// `nft_in_output` of the state NFT). The knobs let each adversarial test flip
/// exactly one thing.
fn fund_tx(
  seed: OutputReference,
  datum: Datum,
  locked: assets.Assets,
  nft_in_output: Int,
  nft_amount: Int,
) -> Transaction {
  let funded =
    Output {
      address: address.from_script(test_policy_id),
      value: locked |> add(test_policy_id, state_nft_name, nft_in_output),
      datum: InlineDatum(datum),
      reference_script: None,
    }
  Transaction {
    ..placeholder,
    inputs: [mock_input(seed)],
    outputs: [funded],
    mint: from_asset(test_policy_id, state_nft_name, nft_amount),
  }
}

fn run_mint(rdmr: StateMintAction, tx: Transaction) -> Bool {
  garantia.mint(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    rdmr,
    test_policy_id,
    tx,
  )
}

fn valid_fund_ada() -> Transaction {
  let seed = mock_output_reference(0)
  fund_tx(seed, mk_datum(Funded, ada, 10_000_000, 100), from_lovelace(10_000_000), 1, 1)
}

test success_fund_locks_exact_ada_and_mints_state_nft() {
  run_mint(MintState, valid_fund_ada())
}

test success_fund_locks_a_native_asset_principal() {
  let seed = mock_output_reference(0)
  // A native-asset principal: min-ada plus exactly 500 of the asset.
  let locked = from_lovelace(2_000_000) |> add(native.policy_id, native.asset_name, 500)
  run_mint(
    MintState,
    fund_tx(seed, mk_datum(Funded, native, 500, 100), locked, 1, 1),
  )
}

test fail_fund_inexact_ada_deposit() fail {
  let seed = mock_output_reference(0)
  // Locks one lovelace less than the datum's principal.
  run_mint(
    MintState,
    fund_tx(seed, mk_datum(Funded, ada, 10_000_000, 100), from_lovelace(9_999_999), 1, 1),
  )
}

test fail_fund_inexact_native_deposit() fail {
  let seed = mock_output_reference(0)
  let locked = from_lovelace(2_000_000) |> add(native.policy_id, native.asset_name, 499)
  run_mint(
    MintState,
    fund_tx(seed, mk_datum(Funded, native, 500, 100), locked, 1, 1),
  )
}

test fail_fund_mints_more_than_one_state_nft() fail {
  let seed = mock_output_reference(0)
  run_mint(
    MintState,
    fund_tx(seed, mk_datum(Funded, ada, 10_000_000, 100), from_lovelace(10_000_000), 2, 2),
  )
}

test fail_fund_state_nft_missing_from_script_output() fail {
  let seed = mock_output_reference(0)
  // The policy mints one token but the script output does not carry it.
  run_mint(
    MintState,
    fund_tx(seed, mk_datum(Funded, ada, 10_000_000, 100), from_lovelace(10_000_000), 0, 1),
  )
}

test fail_fund_without_param_utxo() fail {
  // The one-shot seed is not spent.
  let tx = valid_fund_ada()
  run_mint(MintState, Transaction { ..tx, inputs: [mock_input(mock_output_reference(1))] })
}

test fail_fund_two_script_outputs() fail {
  let tx = valid_fund_ada()
  let extra =
    Output {
      address: address.from_script(test_policy_id),
      value: from_lovelace(2_000_000),
      datum: InlineDatum(mk_datum(Funded, ada, 10_000_000, 100)),
      reference_script: None,
    }
  run_mint(MintState, Transaction { ..tx, outputs: list.push(tx.outputs, extra) })
}

test fail_fund_datum_not_funded_state() fail {
  let seed = mock_output_reference(0)
  run_mint(
    MintState,
    fund_tx(seed, mk_datum(Paid, ada, 10_000_000, 100), from_lovelace(10_000_000), 1, 1),
  )
}

test fail_fund_non_positive_principal() fail {
  let seed = mock_output_reference(0)
  run_mint(
    MintState,
    fund_tx(seed, mk_datum(Funded, ada, 0, 100), from_lovelace(0), 1, 1),
  )
}

test success_burn_state_nft() {
  let tx =
    Transaction { ..placeholder, mint: from_asset(test_policy_id, state_nft_name, -1) }
  run_mint(BurnState, tx)
}

test fail_burn_wrong_amount() fail {
  let tx =
    Transaction { ..placeholder, mint: from_asset(test_policy_id, state_nft_name, -2) }
  run_mint(BurnState, tx)
}

// ---- ExpireUnclaimed (spend) -------------------------------------------------

/// The state UTxO being spent: locked at this script's address, carrying the
/// ADA principal and the state NFT.
fn state_input() -> Input {
  Input {
    output_reference: mock_output_reference(5),
    output: Output {
      address: address.from_script(test_policy_id),
      value: from_lovelace(10_000_000) |> add(test_policy_id, state_nft_name, 1),
      datum: InlineDatum(mk_datum(Funded, ada, 10_000_000, 100)),
      reference_script: None,
    },
  }
}

/// A refund output of `amount` lovelace sent to `addr`.
fn payout(addr: Address, amount: Int) -> Output {
  Output {
    address: addr,
    value: from_lovelace(amount),
    datum: NoDatum,
    reference_script: None,
  }
}

/// A valid ExpireUnclaimed transaction: validity interval strictly after the
/// `claim_deadline` of 100, the full principal back to the depositor, the state
/// NFT burned, the protocol live.
fn valid_expire_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [state_input()],
    outputs: [payout(depositor_address(), 10_000_000)],
    mint: from_asset(test_policy_id, state_nft_name, -1),
    validity_range: interval.after(101),
  }
    |> with_settings(False)
}

fn run_expire(datum: Datum, tx: Transaction) -> Bool {
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    ExpireUnclaimed,
    mock_output_reference(5),
    tx,
  )
}

fn funded_datum() -> Datum {
  mk_datum(Funded, ada, 10_000_000, 100)
}

test success_expire_refunds_depositor_after_deadline() {
  run_expire(funded_datum(), valid_expire_tx())
}

test fail_expire_exactly_at_deadline() fail {
  // Lower bound == claim_deadline: the deadline instant is still in the window.
  run_expire(
    funded_datum(),
    Transaction { ..valid_expire_tx(), validity_range: interval.after(100) },
  )
}

test fail_expire_before_deadline() fail {
  run_expire(
    funded_datum(),
    Transaction { ..valid_expire_tx(), validity_range: interval.after(50) },
  )
}

test fail_expire_interval_crosses_deadline() fail {
  // The interval straddles the boundary, so part of it is before the deadline.
  run_expire(
    funded_datum(),
    Transaction { ..valid_expire_tx(), validity_range: interval.between(50, 150) },
  )
}

test fail_expire_with_open_validity_range() fail {
  // `interval.everything` has a NegativeInfinity lower bound → not after.
  run_expire(
    funded_datum(),
    Transaction { ..valid_expire_tx(), validity_range: interval.everything },
  )
}

test fail_expire_when_claim_pending() fail {
  run_expire(
    mk_datum(ClaimPending, ada, 10_000_000, 100),
    valid_expire_tx(),
  )
}

test fail_expire_when_disputed() fail {
  run_expire(mk_datum(Disputed, ada, 10_000_000, 100), valid_expire_tx())
}

test fail_expire_partial_refund() fail {
  run_expire(
    funded_datum(),
    Transaction {
      ..valid_expire_tx(),
      outputs: [payout(depositor_address(), 9_999_999)],
    },
  )
}

test fail_expire_refund_to_operator_even_when_signed() fail {
  // An admin/operator tries to divert the principal to themselves, and signs.
  let operator = address.from_verification_key(test_operator)
  run_expire(
    funded_datum(),
    Transaction {
      ..valid_expire_tx(),
      outputs: [payout(operator, 10_000_000)],
      extra_signatories: [test_operator],
    },
  )
}

test fail_expire_without_burning_state_nft() fail {
  run_expire(
    funded_datum(),
    Transaction { ..valid_expire_tx(), mint: zero },
  )
}

test fail_expire_when_paused() fail {
  // `with_settings` replaces the reference inputs, so this flips pause to True.
  run_expire(funded_datum(), valid_expire_tx() |> with_settings(True))
}

test fail_expire_without_settings_reference() fail {
  run_expire(
    funded_datum(),
    Transaction {
      ..placeholder,
      inputs: [state_input()],
      outputs: [payout(depositor_address(), 10_000_000)],
      mint: from_asset(test_policy_id, state_nft_name, -1),
      validity_range: interval.after(101),
    },
  )
}

test fail_expire_two_agreements_share_one_refund() fail {
  // Two independent agreements (different script hashes) spent together, with a
  // single refund output — the double-satisfaction attack ADR 0003 closes.
  let second =
    Input {
      output_reference: mock_output_reference(6),
      output: Output {
        address: address.from_script(test_other_policy_id),
        value: from_lovelace(10_000_000) |> add(test_other_policy_id, state_nft_name, 1),
        datum: InlineDatum(funded_datum()),
        reference_script: None,
      },
    }
  let tx = valid_expire_tx()
  run_expire(funded_datum(), Transaction { ..tx, inputs: list.push(tx.inputs, second) })
}

test fail_other_redeemer_still_fail_closed() fail {
  // A non-expire action must stay rejected in V1.
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(funded_datum()),
    MutualSettle,
    mock_output_reference(5),
    valid_expire_tx(),
  )
}
