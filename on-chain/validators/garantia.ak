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
// Fund is enforced by the MINT policy: mint exactly one state NFT, lock the
// exact principal at the script address, and leave a FUNDED datum (ADR
// 0003/0005). Sending funds to the script address does NOT run the spend
// validator, so initialisation is guarded in `mint`, not in `spend`. The spend
// purpose enforces the full lifecycle: ExpireUnclaimed (refund an unclaimed
// agreement after `claim_deadline`), FileClaim (2/3 quorum → CLAIM_PENDING),
// FinalizeClaim (payout once the challenge window is over → PAID), MutualSettle
// (A+B co-signed split → terminal), and the dispute path — Challenge (the
// depositor disputes within the challenge window → DISPUTED), ResolveDispute
// (the arbiter settles a dispute with a bounded split → PAID) and ExpireDispute
// (refund the depositor if the arbiter does not resolve in time → REFUNDED).
// All timing is read from the transaction validity interval, never a frontend
// clock (ADR / US 25).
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
  /// Duration (ms) of the depositor's challenge window, measured AFTER
  /// `claim_deadline`: the window is `[claim_deadline, claim_deadline +
  /// challenge_period]`. Both anchors are immutable, so a claim cannot shorten
  /// it. FinalizeClaim is allowed only once it is over.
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
  /// Close the agreement by mutual agreement: A and B co-sign a split of the
  /// principal. `to_beneficiary` is the share paid to `payout_address` (B); the
  /// remainder (`principal_units - to_beneficiary`) goes to `refund_address`
  /// (A). Both shares are non-negative and together they conserve EXACTLY the
  /// principal — no skim, no inflation. Burns the state NFT → terminal.
  MutualSettle { to_beneficiary: Int }
  /// File a claim. The redeemer carries the attested claim — the amount, the
  /// evidence commitment and the per-claim nonce the 2/3 certifier quorum
  /// co-sign (ADR 0002: the attestation IS the transaction body they sign).
  /// The spend binds the continuing datum to exactly these values, so the claim
  /// recorded on chain (and later paid by FinalizeClaim) is the one attested —
  /// a signature cannot be stretched to a different amount, evidence or nonce.
  FileClaim { claim_amount: Int, evidence_commitment: ByteArray, claim_nonce: ByteArray }
  /// The depositor (A) disputes a pending claim within the challenge window: a
  /// CONTINUING-OUTPUT transition (not a payout) that moves CLAIM_PENDING →
  /// DISPUTED, preserving every other parameter. Blocks the ordinary payout
  /// (FinalizeClaim) and hands the decision to the pre-accepted arbiter.
  Challenge
  FinalizeClaim
  /// The pre-accepted arbiter resolves a dispute with a bounded split:
  /// `to_beneficiary` to `payout_address` (B), the remainder
  /// (`principal_units - to_beneficiary`) to `refund_address` (A). Both shares
  /// are non-negative and together they conserve EXACTLY the principal. Burns
  /// the state NFT → terminal (ADR 0002: the arbiter authorises by co-signing
  /// the transaction body).
  ResolveDispute { to_beneficiary: Int }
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

  /// Spend branch. Reads the Settings UTxO as a reference input (ADR 0006) so no
  /// value is released while the protocol is paused. Every lifecycle action is
  /// implemented: `ExpireUnclaimed`, `FileClaim`, `FinalizeClaim`,
  /// `MutualSettle`, and the dispute path `Challenge`, `ResolveDispute` and
  /// `ExpireDispute`. `Challenge` moves no funds, so it alone is not pause-gated
  /// (the Settings reference input is still required — `protocol_settings.read`
  /// runs for every branch).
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
      // FileClaim: the beneficiary, before `claim_deadline`, with a 2/3 quorum
      // of certifiers co-signing (ADR 0002), files a claim for `0 ≤ amount ≤
      // principal`. FUNDED → CLAIM_PENDING: continue the UTxO with the state
      // NFT and the untouched principal, recording the attested claim.
      FileClaim {
        claim_amount: r_amount,
        evidence_commitment: r_evidence,
        claim_nonce: r_nonce,
      } -> {
        expect Some(d) = datum
        // This very input, and the script hash it is locked under (= the state
        // NFT policy id, since mint and spend share the hash).
        expect Some(own_input) =
          list.find(tx.inputs, fn(input) { input.output_reference == input_ref })
        expect Script(own_hash) = own_input.output.address.payment_credential
        // One agreement per transaction (ADR 0003): exactly one script input,
        // so a payout output cannot satisfy two agreements (double satisfaction).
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
        // The state NFT the spent input carries (one token of this policy).
        expect [Pair(held_name, 1)] =
          own_input.output.value |> tokens(own_hash) |> dict.to_pairs()
        // Exactly one continuing output at this script's own address.
        expect [cont] =
          list.filter(tx.outputs, fn(output) { is_own_script(output, own_hash) })
        expect InlineDatum(raw) = cont.datum
        expect out: Datum = raw
        // 2/3 quorum over the SAME claim, counting DISTINCT certifier keys: a
        // duplicate signature, or a duplicated key in `oracle_keys`, never
        // counts twice (US 11).
        let (o1, o2, o3) = d.oracle_keys
        let signed = fn(k) { list.has(tx.extra_signatories, k) }
        let quorum =
          ( if signed(o1) { 1 } else { 0 } ) + ( if signed(o2) && o2 != o1 {
            1
          } else {
            0
          } ) + ( if signed(o3) && o3 != o1 && o3 != o2 { 1 } else { 0 } )
        // The datum the claim must continue as: the attested claim and
        // `claim_at` recorded, every immutable parameter preserved. Binding the
        // recorded claim to the redeemer's attested values is what makes the
        // certifiers' co-signature mean THIS amount/evidence/nonce, not another.
        let expected =
          Datum {
            ..d,
            state: ClaimPending,
            claim_amount: r_amount,
            evidence_commitment: r_evidence,
            claim_nonce: r_nonce,
            claim_at: out.claim_at,
          }
        and {
          // No claim is admitted while the protocol is paused (ADR 0006).
          !settings.pause_protocol,
          // Only a live agreement can be claimed.
          d.state == Funded,
          list.length(script_inputs) == 1,
          // The beneficiary authorises their own claim.
          signed(d.beneficiary_credential),
          // Quorum of 2 (the protocol fixes the threshold at 2).
          d.threshold == 2,
          quorum >= d.threshold,
          // 0 ≤ claim_amount ≤ principal (US 24): no negative or over-claim.
          r_amount >= 0,
          r_amount <= d.principal_units,
          // Filed at or before `claim_deadline` (US 25): the whole validity
          // interval ends at or before it (the deadline instant still counts).
          interval.is_entirely_before(tx.validity_range, d.claim_deadline + 1),
          // `claim_at` is an audit stamp of the filing time (US 23): a sane
          // value within the agreement's window. The money-relevant timing (the
          // filing cutoff above, the challenge window below) is anchored to the
          // immutable `claim_deadline`, never to this field, so it cannot be used
          // to shrink the depositor's challenge window.
          out.claim_at >= 0,
          out.claim_at <= d.claim_deadline,
          // The continuing output keeps the SAME state NFT and the EXACT
          // principal — nothing is skimmed mid-lifecycle (US 20).
          quantity_of(cont.value, own_hash, held_name) == 1,
          asset_quantity(cont.value, d.asset_id) == d.principal_units,
          // The state NFT is neither minted nor burned: it continues.
          (tx.mint |> tokens(own_hash) |> dict.to_pairs()) == [],
          // Record EXACTLY the attested claim; preserve every other parameter.
          out == expected,
        }
      }
      // FinalizeClaim: once the challenge window is over (ends at
      // `claim_deadline + challenge_period`) and the claim was not disputed, pay
      // `claim_amount` to the beneficiary and the remainder back to the
      // depositor, burning the state NFT. Terminal → PAID.
      FinalizeClaim -> {
        expect Some(d) = datum
        expect Some(own_input) =
          list.find(tx.inputs, fn(input) { input.output_reference == input_ref })
        expect Script(own_hash) = own_input.output.address.payment_credential
        // One agreement per transaction (ADR 0003): exactly one script input, so
        // a single payout output cannot settle two agreements at once.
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
        // The state NFT this input carries is the one burned.
        expect [Pair(held_name, 1)] =
          own_input.output.value |> tokens(own_hash) |> dict.to_pairs()
        expect [Pair(burned_name, -1)] =
          tx.mint |> tokens(own_hash) |> dict.to_pairs()
        // How much of the principal asset lands at an address.
        let paid_to =
          fn(addr: Address) {
            list.foldl(
              tx.outputs,
              0,
              fn(output, acc) {
                if output.address == addr {
                  acc + asset_quantity(output.value, d.asset_id)
                } else {
                  acc
                }
              },
            )
          }
        let refund_amount = d.principal_units - d.claim_amount
        // The beneficiary gets the claim, the depositor the remainder. When both
        // addresses are the same, one output cannot be counted for both halves:
        // require the single total instead (closes a double-count leak).
        let payouts_ok =
          if d.payout_address == d.refund_address {
            paid_to(d.payout_address) >= d.principal_units
          } else {
            paid_to(d.payout_address) >= d.claim_amount && paid_to(
              d.refund_address,
            ) >= refund_amount
          }
        and {
          // No payout is released while the protocol is paused (ADR 0006).
          !settings.pause_protocol,
          // Only a pending claim can be finalized — never a Disputed one (its
          // ordinary payout path is blocked) nor a terminal/funded agreement.
          d.state == ClaimPending,
          list.length(script_inputs) == 1,
          held_name == burned_name,
          // The challenge window is over (US 13/25): the whole validity interval
          // is strictly after `claim_deadline + challenge_period`. Both anchors
          // are immutable, so the window is fixed once the agreement is funded —
          // the beneficiary can neither shorten it nor rush the payout.
          interval.is_entirely_after(
            tx.validity_range,
            d.claim_deadline + d.challenge_period,
          ),
          payouts_ok,
        }
      }
      // MutualSettle: A and B close the agreement of their own accord. Both
      // co-sign (required signers) a non-negative split of EXACTLY the
      // principal — `to_beneficiary` to `payout_address` (B), the remainder to
      // `refund_address` (A) — and the state NFT is burned. Terminal (ADR 0001:
      // the split is the parties', no third party and no application key). Live
      // states only (FUNDED or CLAIM_PENDING — both parties agreeing is
      // authoritative); never from a terminal state.
      MutualSettle { to_beneficiary } -> {
        expect Some(d) = datum
        expect Some(own_input) =
          list.find(tx.inputs, fn(input) { input.output_reference == input_ref })
        expect Script(own_hash) = own_input.output.address.payment_credential
        // One agreement per transaction (ADR 0003): exactly one script input, so
        // a single payout output cannot settle two agreements at once.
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
        // The state NFT this input carries is the one burned.
        expect [Pair(held_name, 1)] =
          own_input.output.value |> tokens(own_hash) |> dict.to_pairs()
        expect [Pair(burned_name, -1)] =
          tx.mint |> tokens(own_hash) |> dict.to_pairs()
        // How much of the principal asset lands at an address.
        let paid_to =
          fn(addr: Address) {
            list.foldl(
              tx.outputs,
              0,
              fn(output, acc) {
                if output.address == addr {
                  acc + asset_quantity(output.value, d.asset_id)
                } else {
                  acc
                }
              },
            )
          }
        // The remainder is fixed from the principal, so the split sums to
        // EXACTLY the principal by construction — no inflation. `to_beneficiary`
        // and `to_depositor` are each non-negative, so neither party's share is
        // negative (a negative `to_beneficiary` or one over the principal is
        // rejected). The beneficiary gets its share, the depositor the
        // remainder; when both addresses are the same, one output cannot be
        // counted for both halves — require the single total instead.
        let to_depositor = d.principal_units - to_beneficiary
        let signed = fn(k) { list.has(tx.extra_signatories, k) }
        let payouts_ok =
          if d.payout_address == d.refund_address {
            paid_to(d.payout_address) >= d.principal_units
          } else {
            paid_to(d.payout_address) >= to_beneficiary && paid_to(
              d.refund_address,
            ) >= to_depositor
          }
        and {
          // Nothing is released while the protocol is paused (ADR 0006).
          !settings.pause_protocol,
          // Only a live agreement can be settled — never a terminal one.
          d.state == Funded || d.state == ClaimPending,
          list.length(script_inputs) == 1,
          held_name == burned_name,
          // BOTH parties authorise the split.
          signed(d.depositor_credential),
          signed(d.beneficiary_credential),
          // A non-negative split that conserves the principal (US 20/24).
          to_beneficiary >= 0,
          to_depositor >= 0,
          payouts_ok,
        }
      }
      // Challenge: the depositor disputes a pending claim WITHIN the challenge
      // window. A CONTINUING-OUTPUT transition (like FileClaim), never a payout:
      // CLAIM_PENDING → DISPUTED, state NFT and principal untouched, every other
      // parameter preserved. This blocks the ordinary payout and hands the
      // decision to the arbiter. No funds move, so it is NOT pause-gated.
      Challenge -> {
        expect Some(d) = datum
        // This very input, and the script hash it is locked under (= the state
        // NFT policy id, since mint and spend share the hash).
        expect Some(own_input) =
          list.find(tx.inputs, fn(input) { input.output_reference == input_ref })
        expect Script(own_hash) = own_input.output.address.payment_credential
        // One agreement per transaction (ADR 0003): exactly one script input.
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
        // The state NFT the spent input carries (one token of this policy).
        expect [Pair(held_name, 1)] =
          own_input.output.value |> tokens(own_hash) |> dict.to_pairs()
        // Exactly one continuing output at this script's own address.
        expect [cont] =
          list.filter(tx.outputs, fn(output) { is_own_script(output, own_hash) })
        expect InlineDatum(raw) = cont.datum
        expect out: Datum = raw
        let signed = fn(k) { list.has(tx.extra_signatories, k) }
        // The datum the dispute must continue as: ONLY `state` flips to
        // DISPUTED; every other field (the recorded claim included) is preserved.
        let expected = Datum { ..d, state: Disputed }
        and {
          // Only a pending claim can be challenged.
          d.state == ClaimPending,
          list.length(script_inputs) == 1,
          // The depositor authorises their own challenge.
          signed(d.depositor_credential),
          // Within the challenge window: the whole validity interval ends at or
          // before its end `claim_deadline + challenge_period` (the end instant
          // still belongs to the window `[claim_deadline, claim_deadline +
          // challenge_period]`, mirroring FileClaim's inclusive deadline). After
          // the window FinalizeClaim takes over, so the two never overlap.
          interval.is_entirely_before(
            tx.validity_range,
            d.claim_deadline + d.challenge_period + 1,
          ),
          // The continuing output keeps the SAME state NFT and the EXACT
          // principal — nothing is skimmed.
          quantity_of(cont.value, own_hash, held_name) == 1,
          asset_quantity(cont.value, d.asset_id) == d.principal_units,
          // The state NFT is neither minted nor burned: it continues.
          (tx.mint |> tokens(own_hash) |> dict.to_pairs()) == [],
          // Flip ONLY the state; preserve every other parameter.
          out == expected,
        }
      }
      // ResolveDispute: the pre-accepted arbiter settles a dispute with a
      // bounded split — `to_beneficiary` to `payout_address` (B), the remainder
      // to `refund_address` (A) — and burns the state NFT. Terminal → PAID. Like
      // MutualSettle, but authorised by the arbiter's signature (ADR 0002), not
      // by A+B, and only while the dispute is live and before the resolution
      // deadline.
      ResolveDispute { to_beneficiary } -> {
        expect Some(d) = datum
        expect Some(own_input) =
          list.find(tx.inputs, fn(input) { input.output_reference == input_ref })
        expect Script(own_hash) = own_input.output.address.payment_credential
        // One agreement per transaction (ADR 0003): exactly one script input, so
        // a single payout output cannot settle two agreements at once.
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
        // The state NFT this input carries is the one burned.
        expect [Pair(held_name, 1)] =
          own_input.output.value |> tokens(own_hash) |> dict.to_pairs()
        expect [Pair(burned_name, -1)] =
          tx.mint |> tokens(own_hash) |> dict.to_pairs()
        // How much of the principal asset lands at an address.
        let paid_to =
          fn(addr: Address) {
            list.foldl(
              tx.outputs,
              0,
              fn(output, acc) {
                if output.address == addr {
                  acc + asset_quantity(output.value, d.asset_id)
                } else {
                  acc
                }
              },
            )
          }
        // The remainder is fixed from the principal, so the split sums to EXACTLY
        // the principal by construction — no inflation. Both shares are
        // non-negative. The beneficiary gets its share, the depositor the
        // remainder; when both addresses are the same, one output cannot be
        // counted for both halves — require the single total instead.
        let to_depositor = d.principal_units - to_beneficiary
        let signed = fn(k) { list.has(tx.extra_signatories, k) }
        let payouts_ok =
          if d.payout_address == d.refund_address {
            paid_to(d.payout_address) >= d.principal_units
          } else {
            paid_to(d.payout_address) >= to_beneficiary && paid_to(
              d.refund_address,
            ) >= to_depositor
          }
        and {
          // No payout is released while the protocol is paused (ADR 0006).
          !settings.pause_protocol,
          // Only a live dispute can be resolved — never a pending, funded or
          // terminal agreement.
          d.state == Disputed,
          list.length(script_inputs) == 1,
          held_name == burned_name,
          // The pre-accepted arbiter authorises the resolution (ADR 0002).
          signed(d.arbiter_key),
          // Before the resolution deadline: the whole validity interval ends at
          // or before it (the deadline instant still belongs to the resolve
          // window; after it ExpireDispute takes over, so the two never overlap).
          interval.is_entirely_before(
            tx.validity_range,
            d.resolution_deadline + 1,
          ),
          // A non-negative split that conserves the principal (US 20/24).
          to_beneficiary >= 0,
          to_depositor >= 0,
          payouts_ok,
        }
      }
      // ExpireDispute: the arbiter failed to resolve before `resolution_deadline`
      // (ADR 0004), so refund the FULL principal to the depositor and burn the
      // state NFT. Terminal → REFUNDED. Mirrors ExpireUnclaimed, but from DISPUTED
      // and timed against the resolution deadline.
      ExpireDispute -> {
        expect Some(d) = datum
        expect Some(own_input) =
          list.find(tx.inputs, fn(input) { input.output_reference == input_ref })
        expect Script(own_hash) = own_input.output.address.payment_credential
        // One agreement per transaction (ADR 0003): exactly one script input.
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
          // Only a live dispute can expire into a refund.
          d.state == Disputed,
          list.length(script_inputs) == 1,
          held_name == burned_name,
          // The resolution deadline has passed: the whole validity interval is
          // strictly AFTER `resolution_deadline` (the deadline instant still
          // belongs to the resolve window, so a timely ResolveDispute cannot
          // overlap this branch).
          interval.is_entirely_after(tx.validity_range, d.resolution_deadline),
          refunded >= d.principal_units,
        }
      }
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

// ---- FileClaim (spend) -------------------------------------------------------

const claim_nonce: ByteArray = "claim-nonce-01"

const evidence: ByteArray = "evidence-commitment-01"

/// The CLAIM_PENDING datum a FileClaim should continue: the FUNDED datum with
/// the attested claim and `claim_at` recorded, everything else preserved.
fn claim_pending_datum(claim_amount: Int, claim_at: Int) -> Datum {
  Datum {
    ..funded_datum(),
    state: ClaimPending,
    claim_amount,
    evidence_commitment: evidence,
    claim_nonce,
    claim_at,
  }
}

/// The continuing output of a FileClaim: locked at the script's own address,
/// still carrying the principal and the state NFT, with the CLAIM_PENDING datum.
fn claim_output(datum: Datum) -> Output {
  Output {
    address: address.from_script(test_policy_id),
    value: from_lovelace(10_000_000) |> add(test_policy_id, state_nft_name, 1),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

/// A FileClaim transaction: it spends the FUNDED state UTxO and continues it as
/// CLAIM_PENDING, co-signed by `signatories`, within `validity_range`, with the
/// Settings reference input present and unpaused.
fn file_claim_tx(
  out: Output,
  signatories: List<VerificationKeyHash>,
  validity_range: interval.Interval,
) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [state_input()],
    outputs: [out],
    extra_signatories: signatories,
    validity_range,
  }
    |> with_settings(False)
}

const claim_amount: Int = 4_000_000

const claim_at: Int = 90

fn file_claim_redeemer() -> Redeemer {
  FileClaim { claim_amount, evidence_commitment: evidence, claim_nonce }
}

/// B plus two of the three certifiers sign; the claim is recorded as attested.
fn valid_file_claim_tx() -> Transaction {
  file_claim_tx(
    claim_output(claim_pending_datum(claim_amount, claim_at)),
    [test_beneficiary, test_oracle_1, test_oracle_2],
    interval.before(claim_at),
  )
}

fn run_file_claim(datum: Datum, redeemer: Redeemer, tx: Transaction) -> Bool {
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    redeemer,
    mock_output_reference(5),
    tx,
  )
}

test success_file_claim_two_of_three_quorum() {
  run_file_claim(funded_datum(), file_claim_redeemer(), valid_file_claim_tx())
}

test success_file_claim_posix_times_and_exclusive_upper_bound() {
  // Mirrors a real wallet-built tx: POSIX-millisecond deadlines and an EXCLUSIVE
  // upper validity bound (the ledger's invalid_hereafter), which the inclusive
  // `interval.before` used by the other tests never exercises.
  let d =
    Datum {
      ..funded_datum(),
      due_at: 1797060496000,
      claim_deadline: 1797060496000,
      challenge_period: 10000,
    }
  let out =
    Datum {
      ..d,
      state: ClaimPending,
      claim_amount: 4_000_000,
      evidence_commitment: evidence,
      claim_nonce,
      claim_at: 1797060458000,
    }
  let r = FileClaim { claim_amount: 4_000_000, evidence_commitment: evidence, claim_nonce }
  let vr =
    interval.Interval {
      lower_bound: interval.IntervalBound {
        bound_type: interval.NegativeInfinity,
        is_inclusive: True,
      },
      upper_bound: interval.IntervalBound {
        bound_type: interval.Finite(1797060458000),
        is_inclusive: False,
      },
    }
  run_file_claim(
    d,
    r,
    file_claim_tx(claim_output(out), [test_beneficiary, test_oracle_1, test_oracle_2], vr),
  )
}

test success_file_claim_any_two_certifiers() {
  // A different 2-of-3 pair (o2 + o3) also reaches quorum.
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(
      claim_output(claim_pending_datum(claim_amount, claim_at)),
      [test_beneficiary, test_oracle_2, test_oracle_3],
      interval.before(claim_at),
    ),
  )
}

test success_file_claim_full_principal() {
  // Claiming the entire principal is in bounds.
  let r = FileClaim { claim_amount: 10_000_000, evidence_commitment: evidence, claim_nonce }
  run_file_claim(
    funded_datum(),
    r,
    file_claim_tx(
      claim_output(claim_pending_datum(10_000_000, claim_at)),
      [test_beneficiary, test_oracle_1, test_oracle_2],
      interval.before(claim_at),
    ),
  )
}

test fail_file_claim_single_oracle_signature() fail {
  // Only one certifier signs: below the 2/3 quorum.
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(
      claim_output(claim_pending_datum(claim_amount, claim_at)),
      [test_beneficiary, test_oracle_1],
      interval.before(claim_at),
    ),
  )
}

test fail_file_claim_duplicate_oracle_signature() fail {
  // The same certifier signs twice: a duplicate never counts as two (US 11).
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(
      claim_output(claim_pending_datum(claim_amount, claim_at)),
      [test_beneficiary, test_oracle_1, test_oracle_1],
      interval.before(claim_at),
    ),
  )
}

test fail_file_claim_duplicate_oracle_key_not_counted_twice() fail {
  // Two of the three `oracle_keys` are the same key, and only it signs. Counting
  // distinct keys, that is a quorum of one — a single signature cannot pass.
  let d =
    Datum { ..funded_datum(), oracle_keys: (test_oracle_1, test_oracle_1, test_oracle_3) }
  let out = Datum { ..claim_pending_datum(claim_amount, claim_at), oracle_keys: (test_oracle_1, test_oracle_1, test_oracle_3) }
  run_file_claim(
    d,
    file_claim_redeemer(),
    file_claim_tx(claim_output(out), [test_beneficiary, test_oracle_1], interval.before(claim_at)),
  )
}

test fail_file_claim_no_beneficiary_signature() fail {
  // The quorum signs but the beneficiary does not authorise their own claim.
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(
      claim_output(claim_pending_datum(claim_amount, claim_at)),
      [test_oracle_1, test_oracle_2],
      interval.before(claim_at),
    ),
  )
}

test fail_file_claim_recorded_amount_differs_from_attested() fail {
  // The quorum attested 4 ADA (redeemer) but the datum records 5 ADA — both in
  // bounds, so only the attestation binding rejects it.
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(
      claim_output(claim_pending_datum(5_000_000, claim_at)),
      [test_beneficiary, test_oracle_1, test_oracle_2],
      interval.before(claim_at),
    ),
  )
}

test fail_file_claim_recorded_evidence_differs_from_attested() fail {
  let out = Datum { ..claim_pending_datum(claim_amount, claim_at), evidence_commitment: "other-evidence" }
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(claim_output(out), [test_beneficiary, test_oracle_1, test_oracle_2], interval.before(claim_at)),
  )
}

test fail_file_claim_recorded_nonce_differs_from_attested() fail {
  let out = Datum { ..claim_pending_datum(claim_amount, claim_at), claim_nonce: "other-nonce" }
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(claim_output(out), [test_beneficiary, test_oracle_1, test_oracle_2], interval.before(claim_at)),
  )
}

test fail_file_claim_mutates_immutable_agreement_id() fail {
  // A claim "over a different agreement": the continuing datum changes an
  // immutable parameter, which the preservation check rejects.
  let out = Datum { ..claim_pending_datum(claim_amount, claim_at), agreement_id: "different-agreement" }
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(claim_output(out), [test_beneficiary, test_oracle_1, test_oracle_2], interval.before(claim_at)),
  )
}

test fail_file_claim_negative_amount() fail {
  let r = FileClaim { claim_amount: -1, evidence_commitment: evidence, claim_nonce }
  run_file_claim(
    funded_datum(),
    r,
    file_claim_tx(claim_output(claim_pending_datum(-1, claim_at)), [test_beneficiary, test_oracle_1, test_oracle_2], interval.before(claim_at)),
  )
}

test fail_file_claim_amount_over_principal() fail {
  let r = FileClaim { claim_amount: 10_000_001, evidence_commitment: evidence, claim_nonce }
  run_file_claim(
    funded_datum(),
    r,
    file_claim_tx(claim_output(claim_pending_datum(10_000_001, claim_at)), [test_beneficiary, test_oracle_1, test_oracle_2], interval.before(claim_at)),
  )
}

test fail_file_claim_after_deadline() fail {
  // The validity interval extends past `claim_deadline` (100): too late to file.
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(
      claim_output(claim_pending_datum(claim_amount, claim_at)),
      [test_beneficiary, test_oracle_1, test_oracle_2],
      interval.before(150),
    ),
  )
}

test fail_file_claim_claim_at_after_deadline() fail {
  // `claim_at` records a filing time past the claim deadline (100): impossible.
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(
      claim_output(claim_pending_datum(claim_amount, 101)),
      [test_beneficiary, test_oracle_1, test_oracle_2],
      interval.before(claim_at),
    ),
  )
}

test fail_file_claim_skims_principal() fail {
  // The continuing output keeps one lovelace less than the principal.
  let out =
    Output {
      address: address.from_script(test_policy_id),
      value: from_lovelace(9_999_999) |> add(test_policy_id, state_nft_name, 1),
      datum: InlineDatum(claim_pending_datum(claim_amount, claim_at)),
      reference_script: None,
    }
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    file_claim_tx(out, [test_beneficiary, test_oracle_1, test_oracle_2], interval.before(claim_at)),
  )
}

test fail_file_claim_burns_state_nft() fail {
  // The state NFT must continue, not be burned, in a FileClaim.
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    Transaction {
      ..valid_file_claim_tx(),
      mint: from_asset(test_policy_id, state_nft_name, -1),
    },
  )
}

test fail_file_claim_not_from_funded_state() fail {
  // The agreement is already CLAIM_PENDING: no second claim.
  run_file_claim(
    mk_datum(ClaimPending, ada, 10_000_000, 100),
    file_claim_redeemer(),
    valid_file_claim_tx(),
  )
}

test fail_file_claim_when_paused() fail {
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    valid_file_claim_tx() |> with_settings(True),
  )
}

test fail_file_claim_without_settings_reference() fail {
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    Transaction {
      ..placeholder,
      inputs: [state_input()],
      outputs: [claim_output(claim_pending_datum(claim_amount, claim_at))],
      extra_signatories: [test_beneficiary, test_oracle_1, test_oracle_2],
      validity_range: interval.before(claim_at),
    },
  )
}

test fail_file_claim_two_agreements_share_one_tx() fail {
  // Two script inputs in one tx (double satisfaction): exactly one is allowed.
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
  let tx = valid_file_claim_tx()
  run_file_claim(
    funded_datum(),
    file_claim_redeemer(),
    Transaction { ..tx, inputs: list.push(tx.inputs, second) },
  )
}

// ---- FinalizeClaim (spend) ---------------------------------------------------

fn beneficiary_address() -> Address {
  address.from_verification_key(test_beneficiary)
}

/// A CLAIM_PENDING datum: 4 ADA claimed, filed at 90, with a challenge window of
/// 20 that ends at claim_deadline + challenge_period = 100 + 20 = 120.
fn finalize_datum() -> Datum {
  Datum {
    ..mk_datum(ClaimPending, ada, 10_000_000, 100),
    claim_amount: 4_000_000,
    claim_at: 90,
    challenge_period: 20,
  }
}

/// The CLAIM_PENDING state UTxO being finalized.
fn claim_pending_input() -> Input {
  Input {
    output_reference: mock_output_reference(5),
    output: Output {
      address: address.from_script(test_policy_id),
      value: from_lovelace(10_000_000) |> add(test_policy_id, state_nft_name, 1),
      datum: InlineDatum(finalize_datum()),
      reference_script: None,
    },
  }
}

/// A valid FinalizeClaim: the challenge window (ends at 120) is over, the claim
/// amount goes to the beneficiary, the remainder to the depositor, the NFT burns.
fn valid_finalize_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [claim_pending_input()],
    outputs: [
      payout(beneficiary_address(), 4_000_000),
      payout(depositor_address(), 6_000_000),
    ],
    mint: from_asset(test_policy_id, state_nft_name, -1),
    validity_range: interval.after(121),
  }
    |> with_settings(False)
}

fn run_finalize(datum: Datum, tx: Transaction) -> Bool {
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    FinalizeClaim,
    mock_output_reference(5),
    tx,
  )
}

test success_finalize_pays_beneficiary_and_refunds_remainder() {
  run_finalize(finalize_datum(), valid_finalize_tx())
}

test success_finalize_full_claim_to_beneficiary() {
  // The whole principal was claimed: it all goes to the beneficiary.
  let d = Datum { ..finalize_datum(), claim_amount: 10_000_000 }
  let tx =
    Transaction {
      ..valid_finalize_tx(),
      inputs: [
        Input {
          output_reference: mock_output_reference(5),
          output: Output {
            address: address.from_script(test_policy_id),
            value: from_lovelace(10_000_000) |> add(test_policy_id, state_nft_name, 1),
            datum: InlineDatum(d),
            reference_script: None,
          },
        },
      ],
      outputs: [payout(beneficiary_address(), 10_000_000)],
    }
      |> with_settings(False)
  run_finalize(d, tx)
}

test success_finalize_same_payout_and_refund_address() {
  // Beneficiary and depositor share an address: a single output of the whole
  // principal satisfies both halves.
  let d = Datum { ..finalize_datum(), payout_address: depositor_address() }
  let tx =
    Transaction {
      ..valid_finalize_tx(),
      outputs: [payout(depositor_address(), 10_000_000)],
    }
      |> with_settings(False)
  run_finalize(d, tx)
}

test fail_finalize_at_window_end() fail {
  // Lower bound == claim_deadline + challenge_period (120): not yet over.
  run_finalize(
    finalize_datum(),
    Transaction { ..valid_finalize_tx(), validity_range: interval.after(120) },
  )
}

test fail_finalize_before_window_end() fail {
  run_finalize(
    finalize_datum(),
    Transaction { ..valid_finalize_tx(), validity_range: interval.between(50, 115) },
  )
}

test fail_finalize_of_disputed_claim() fail {
  // A disputed claim's ordinary payout path is blocked.
  run_finalize(Datum { ..finalize_datum(), state: Disputed }, valid_finalize_tx())
}

test fail_finalize_of_funded_agreement() fail {
  run_finalize(Datum { ..finalize_datum(), state: Funded }, valid_finalize_tx())
}

test fail_finalize_beneficiary_underpaid() fail {
  run_finalize(
    finalize_datum(),
    Transaction {
      ..valid_finalize_tx(),
      outputs: [
        payout(beneficiary_address(), 3_999_999),
        payout(depositor_address(), 6_000_000),
      ],
    },
  )
}

test fail_finalize_depositor_underpaid() fail {
  run_finalize(
    finalize_datum(),
    Transaction {
      ..valid_finalize_tx(),
      outputs: [
        payout(beneficiary_address(), 4_000_000),
        payout(depositor_address(), 5_999_999),
      ],
    },
  )
}

test fail_finalize_same_address_single_output_double_counted() fail {
  // Beneficiary and depositor share an address. A single 6 ADA output (the
  // remainder) must NOT be counted for both the 4 ADA claim and the 6 ADA
  // remainder: two independent `>=` checks would wrongly accept it (6 ≥ 4 and
  // 6 ≥ 6), so only requiring the full 10 ADA total rejects the leak.
  let d = Datum { ..finalize_datum(), payout_address: depositor_address() }
  let tx =
    Transaction {
      ..valid_finalize_tx(),
      outputs: [payout(depositor_address(), 6_000_000)],
    }
      |> with_settings(False)
  run_finalize(d, tx)
}

test fail_finalize_without_burning_state_nft() fail {
  run_finalize(finalize_datum(), Transaction { ..valid_finalize_tx(), mint: zero })
}

test fail_finalize_when_paused() fail {
  run_finalize(finalize_datum(), valid_finalize_tx() |> with_settings(True))
}

test finalize_blocked_when_paused_but_allowed_when_unpaused() {
  // The ContractsLibrary pause switch is the ONLY variable here (ADR 0006): the
  // same claim, challenge window and payouts, toggled by `pause_protocol` in the
  // Settings reference input. Paused → the validator's `and {}` returns False
  // (it does not crash), so finalize is REJECTED; unpaused → it is ALLOWED. This
  // pins the toggle a `fail` test alone cannot distinguish from an incidental
  // crash, and is the on-chain mirror of the devnet pause/unpause e2e.
  !run_finalize(finalize_datum(), valid_finalize_tx() |> with_settings(True)) && run_finalize(
    finalize_datum(),
    valid_finalize_tx() |> with_settings(False),
  )
}

test fail_finalize_without_settings_reference() fail {
  run_finalize(
    finalize_datum(),
    Transaction {
      ..placeholder,
      inputs: [claim_pending_input()],
      outputs: [
        payout(beneficiary_address(), 4_000_000),
        payout(depositor_address(), 6_000_000),
      ],
      mint: from_asset(test_policy_id, state_nft_name, -1),
      validity_range: interval.after(121),
    },
  )
}

test fail_finalize_two_agreements_share_one_tx() fail {
  let second =
    Input {
      output_reference: mock_output_reference(6),
      output: Output {
        address: address.from_script(test_other_policy_id),
        value: from_lovelace(10_000_000) |> add(test_other_policy_id, state_nft_name, 1),
        datum: InlineDatum(finalize_datum()),
        reference_script: None,
      },
    }
  let tx = valid_finalize_tx()
  run_finalize(finalize_datum(), Transaction { ..tx, inputs: list.push(tx.inputs, second) })
}

// ---- MutualSettle (spend) ----------------------------------------------------

/// The beneficiary's share in the baseline mutual settlement. The remainder
/// (`10_000_000 - settle_to_b`) goes to the depositor.
const settle_to_b: Int = 200

/// A valid MutualSettle: A and B BOTH sign, `settle_to_b` of the principal goes
/// to the beneficiary and the remainder to the depositor (together exactly the
/// principal), the state NFT is burned, the protocol is live, one script input.
fn valid_mutual_settle_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [state_input()],
    outputs: [
      payout(beneficiary_address(), settle_to_b),
      payout(depositor_address(), 10_000_000 - settle_to_b),
    ],
    mint: from_asset(test_policy_id, state_nft_name, -1),
    extra_signatories: [test_depositor, test_beneficiary],
  }
    |> with_settings(False)
}

fn run_mutual_settle(datum: Datum, to_beneficiary: Int, tx: Transaction) -> Bool {
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    MutualSettle { to_beneficiary },
    mock_output_reference(5),
    tx,
  )
}

test success_mutual_settle_splits_principal() {
  // 200 to B, the remainder to A — a non-negative split conserving the principal.
  run_mutual_settle(funded_datum(), settle_to_b, valid_mutual_settle_tx())
}

test success_mutual_settle_full_refund_zero_to_beneficiary() {
  // A 0-to-B split: the whole principal returns to the depositor. A and B still
  // both sign — the agreement is closed by mutual agreement.
  run_mutual_settle(
    funded_datum(),
    0,
    Transaction {
      ..valid_mutual_settle_tx(),
      outputs: [payout(depositor_address(), 10_000_000)],
    },
  )
}

test success_mutual_settle_from_claim_pending() {
  // A pending claim can still be closed by mutual agreement (authoritative).
  run_mutual_settle(
    mk_datum(ClaimPending, ada, 10_000_000, 100),
    settle_to_b,
    valid_mutual_settle_tx(),
  )
}

test fail_mutual_settle_missing_depositor_signature() fail {
  // Only B signs: A has not authorised the split.
  run_mutual_settle(
    funded_datum(),
    settle_to_b,
    Transaction { ..valid_mutual_settle_tx(), extra_signatories: [test_beneficiary] },
  )
}

test fail_mutual_settle_missing_beneficiary_signature() fail {
  // Only A signs: B has not authorised the split.
  run_mutual_settle(
    funded_datum(),
    settle_to_b,
    Transaction { ..valid_mutual_settle_tx(), extra_signatories: [test_depositor] },
  )
}

test fail_mutual_settle_skims_principal() fail {
  // The depositor is underpaid by one unit: the split no longer conserves the
  // principal, so `payouts_ok` rejects it.
  run_mutual_settle(
    funded_datum(),
    settle_to_b,
    Transaction {
      ..valid_mutual_settle_tx(),
      outputs: [
        payout(beneficiary_address(), settle_to_b),
        payout(depositor_address(), 10_000_000 - settle_to_b - 1),
      ],
    },
  )
}

test fail_mutual_settle_negative_beneficiary_share() fail {
  // A negative beneficiary share: the depositor is paid `principal + 1` and B
  // nothing, so ONLY `to_beneficiary >= 0` rejects it.
  run_mutual_settle(
    funded_datum(),
    -1,
    Transaction {
      ..valid_mutual_settle_tx(),
      outputs: [payout(depositor_address(), 10_000_001)],
    },
  )
}

test fail_mutual_settle_inflates_beneficiary_share() fail {
  // A beneficiary share over the principal: B is paid `principal + 1` and A
  // nothing, so the remainder is negative and ONLY `to_depositor >= 0` rejects.
  run_mutual_settle(
    funded_datum(),
    10_000_001,
    Transaction {
      ..valid_mutual_settle_tx(),
      outputs: [payout(beneficiary_address(), 10_000_001)],
    },
  )
}

test fail_mutual_settle_without_burning_state_nft() fail {
  run_mutual_settle(
    funded_datum(),
    settle_to_b,
    Transaction { ..valid_mutual_settle_tx(), mint: zero },
  )
}

test fail_mutual_settle_from_terminal_paid_state() fail {
  // A terminal agreement cannot be re-settled.
  run_mutual_settle(mk_datum(Paid, ada, 10_000_000, 100), settle_to_b, valid_mutual_settle_tx())
}

test fail_mutual_settle_from_terminal_refunded_state() fail {
  run_mutual_settle(mk_datum(Refunded, ada, 10_000_000, 100), settle_to_b, valid_mutual_settle_tx())
}

test fail_mutual_settle_when_paused() fail {
  run_mutual_settle(funded_datum(), settle_to_b, valid_mutual_settle_tx() |> with_settings(True))
}

test mutual_settle_blocked_when_paused_but_allowed_when_unpaused() {
  // The ContractsLibrary pause switch is the ONLY variable (ADR 0006): the same
  // signed split, toggled by `pause_protocol` in the Settings reference input.
  // Paused → the validator's `and {}` returns False (REJECTED); unpaused →
  // ALLOWED. This pins the toggle a `fail` test alone cannot distinguish from an
  // incidental crash, mirroring the devnet pause/unpause e2e.
  !run_mutual_settle(funded_datum(), settle_to_b, valid_mutual_settle_tx() |> with_settings(True)) && run_mutual_settle(
    funded_datum(),
    settle_to_b,
    valid_mutual_settle_tx() |> with_settings(False),
  )
}

test fail_mutual_settle_without_settings_reference() fail {
  // No Settings reference input: `protocol_settings.read` finds none and the
  // spend fails closed. The A+B signers, the burn and the outputs are all kept,
  // so the absent reference input is the only difference from the baseline.
  run_mutual_settle(
    funded_datum(),
    settle_to_b,
    Transaction {
      ..placeholder,
      inputs: [state_input()],
      outputs: [
        payout(beneficiary_address(), settle_to_b),
        payout(depositor_address(), 10_000_000 - settle_to_b),
      ],
      mint: from_asset(test_policy_id, state_nft_name, -1),
      extra_signatories: [test_depositor, test_beneficiary],
    },
  )
}

test fail_mutual_settle_two_agreements_share_one_tx() fail {
  // Two script inputs in one tx (double satisfaction): exactly one is allowed.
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
  let tx = valid_mutual_settle_tx()
  run_mutual_settle(
    funded_datum(),
    settle_to_b,
    Transaction { ..tx, inputs: list.push(tx.inputs, second) },
  )
}

// ---- Challenge (spend) -------------------------------------------------------

/// The CLAIM_PENDING datum a dispute acts on: 4 ADA claimed, filed at 90, a
/// challenge window of 20 (ends at claim_deadline + challenge_period = 120), and
/// a resolution deadline of 200.
fn disputable_datum() -> Datum {
  Datum { ..finalize_datum(), resolution_deadline: 200 }
}

/// The DISPUTED datum a Challenge continues to: the disputable datum with ONLY
/// `state` flipped. Every other field (the recorded claim included) is preserved.
fn disputed_datum() -> Datum {
  Datum { ..disputable_datum(), state: Disputed }
}

/// The CLAIM_PENDING state UTxO being challenged.
fn challenge_input() -> Input {
  Input {
    output_reference: mock_output_reference(5),
    output: Output {
      address: address.from_script(test_policy_id),
      value: from_lovelace(10_000_000) |> add(test_policy_id, state_nft_name, 1),
      datum: InlineDatum(disputable_datum()),
      reference_script: None,
    },
  }
}

/// A valid Challenge: the depositor signs, within the challenge window (ends at
/// 120), the state NFT and the full principal continue, and ONLY the state flips
/// to DISPUTED. No funds move, so the protocol is live but pause is irrelevant.
fn valid_challenge_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [challenge_input()],
    outputs: [claim_output(disputed_datum())],
    extra_signatories: [test_depositor],
    validity_range: interval.before(110),
  }
    |> with_settings(False)
}

fn run_challenge(datum: Datum, tx: Transaction) -> Bool {
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    Challenge,
    mock_output_reference(5),
    tx,
  )
}

test success_challenge_disputes_pending_claim() {
  run_challenge(disputable_datum(), valid_challenge_tx())
}

test success_challenge_at_window_end() {
  // Upper bound == claim_deadline + challenge_period (120): the window end
  // instant still belongs to the challenge window, so a challenge is admitted.
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), validity_range: interval.before(120) },
  )
}

test success_challenge_when_paused() {
  // Challenge moves no funds, so it is NOT pause-gated: it succeeds even while
  // the protocol is paused (the Settings reference input is still present).
  run_challenge(disputable_datum(), valid_challenge_tx() |> with_settings(True))
}

test fail_challenge_after_window_end() fail {
  // The interval reaches past the window end (120): too late to challenge.
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), validity_range: interval.before(150) },
  )
}

test fail_challenge_interval_crosses_window_end() fail {
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), validity_range: interval.between(110, 130) },
  )
}

test fail_challenge_with_open_validity_range() fail {
  // An open upper bound (PositiveInfinity) is never entirely before the window.
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), validity_range: interval.after(50) },
  )
}

test fail_challenge_wrong_signer() fail {
  // The beneficiary, not the depositor, signs: only A may challenge.
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), extra_signatories: [test_beneficiary] },
  )
}

test fail_challenge_no_signature() fail {
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), extra_signatories: [] },
  )
}

test fail_challenge_from_funded_state() fail {
  // Only a pending claim can be challenged — never a funded agreement.
  run_challenge(
    Datum { ..disputable_datum(), state: Funded },
    valid_challenge_tx(),
  )
}

test fail_challenge_from_disputed_state() fail {
  // No second challenge: the agreement is already disputed.
  run_challenge(disputed_datum(), valid_challenge_tx())
}

test fail_challenge_state_stays_claim_pending() fail {
  // The continuing output must flip to DISPUTED, not stay CLAIM_PENDING.
  run_challenge(
    disputable_datum(),
    Transaction {
      ..valid_challenge_tx(),
      outputs: [claim_output(disputable_datum())],
    },
  )
}

test fail_challenge_mutates_claim_amount() fail {
  // A challenge may not rewrite the recorded claim amount.
  let out = Datum { ..disputed_datum(), claim_amount: 5_000_000 }
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), outputs: [claim_output(out)] },
  )
}

test fail_challenge_mutates_evidence_commitment() fail {
  let out = Datum { ..disputed_datum(), evidence_commitment: "other-evidence" }
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), outputs: [claim_output(out)] },
  )
}

test fail_challenge_mutates_claim_nonce() fail {
  let out = Datum { ..disputed_datum(), claim_nonce: "other-nonce" }
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), outputs: [claim_output(out)] },
  )
}

test fail_challenge_mutates_immutable_agreement_id() fail {
  let out = Datum { ..disputed_datum(), agreement_id: "different-agreement" }
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), outputs: [claim_output(out)] },
  )
}

test fail_challenge_burns_state_nft() fail {
  // The state NFT must continue, not be burned, in a Challenge.
  run_challenge(
    disputable_datum(),
    Transaction {
      ..valid_challenge_tx(),
      mint: from_asset(test_policy_id, state_nft_name, -1),
    },
  )
}

test fail_challenge_skims_principal() fail {
  // The continuing output keeps one lovelace less than the principal.
  let out =
    Output {
      address: address.from_script(test_policy_id),
      value: from_lovelace(9_999_999) |> add(test_policy_id, state_nft_name, 1),
      datum: InlineDatum(disputed_datum()),
      reference_script: None,
    }
  run_challenge(
    disputable_datum(),
    Transaction { ..valid_challenge_tx(), outputs: [out] },
  )
}

test fail_challenge_without_settings_reference() fail {
  // No Settings reference input: `protocol_settings.read` finds none and the
  // spend fails closed, even though Challenge itself does not read the flag.
  run_challenge(
    disputable_datum(),
    Transaction {
      ..placeholder,
      inputs: [challenge_input()],
      outputs: [claim_output(disputed_datum())],
      extra_signatories: [test_depositor],
      validity_range: interval.before(110),
    },
  )
}

test fail_challenge_two_agreements_share_one_tx() fail {
  // Two script inputs in one tx (double satisfaction): exactly one is allowed.
  let second =
    Input {
      output_reference: mock_output_reference(6),
      output: Output {
        address: address.from_script(test_other_policy_id),
        value: from_lovelace(10_000_000) |> add(test_other_policy_id, state_nft_name, 1),
        datum: InlineDatum(disputable_datum()),
        reference_script: None,
      },
    }
  let tx = valid_challenge_tx()
  run_challenge(
    disputable_datum(),
    Transaction { ..tx, inputs: list.push(tx.inputs, second) },
  )
}

// ---- ResolveDispute (spend) --------------------------------------------------

/// The DISPUTED state UTxO being resolved.
fn disputed_input() -> Input {
  Input {
    output_reference: mock_output_reference(5),
    output: Output {
      address: address.from_script(test_policy_id),
      value: from_lovelace(10_000_000) |> add(test_policy_id, state_nft_name, 1),
      datum: InlineDatum(disputed_datum()),
      reference_script: None,
    },
  }
}

/// The arbiter's split: 3 ADA to the beneficiary, the remainder to the depositor.
const resolve_to_b: Int = 3_000_000

/// A valid ResolveDispute: the arbiter signs, before the resolution deadline
/// (200), `resolve_to_b` goes to B and the remainder to A (together exactly the
/// principal), the state NFT is burned, the protocol is live, one script input.
fn valid_resolve_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [disputed_input()],
    outputs: [
      payout(beneficiary_address(), resolve_to_b),
      payout(depositor_address(), 10_000_000 - resolve_to_b),
    ],
    mint: from_asset(test_policy_id, state_nft_name, -1),
    extra_signatories: [test_arbiter],
    validity_range: interval.before(150),
  }
    |> with_settings(False)
}

fn run_resolve(datum: Datum, to_beneficiary: Int, tx: Transaction) -> Bool {
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    ResolveDispute { to_beneficiary },
    mock_output_reference(5),
    tx,
  )
}

test success_resolve_splits_principal() {
  run_resolve(disputed_datum(), resolve_to_b, valid_resolve_tx())
}

test success_resolve_at_resolution_deadline() {
  // Upper bound == resolution_deadline (200): the deadline instant still belongs
  // to the resolve window, so the arbiter can still resolve.
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), validity_range: interval.before(200) },
  )
}

test success_resolve_full_to_beneficiary() {
  // The arbiter awards the entire principal to the beneficiary.
  run_resolve(
    disputed_datum(),
    10_000_000,
    Transaction {
      ..valid_resolve_tx(),
      outputs: [payout(beneficiary_address(), 10_000_000)],
    },
  )
}

test success_resolve_full_to_depositor() {
  // The arbiter awards the entire principal back to the depositor (0 to B).
  run_resolve(
    disputed_datum(),
    0,
    Transaction {
      ..valid_resolve_tx(),
      outputs: [payout(depositor_address(), 10_000_000)],
    },
  )
}

test success_resolve_same_payout_and_refund_address() {
  // Payout and refund share an address: a single output of the whole principal
  // satisfies both halves.
  let d = Datum { ..disputed_datum(), payout_address: depositor_address() }
  let tx =
    Transaction {
      ..valid_resolve_tx(),
      outputs: [payout(depositor_address(), 10_000_000)],
    }
      |> with_settings(False)
  run_resolve(d, resolve_to_b, tx)
}

test fail_resolve_signed_by_depositor_not_arbiter() fail {
  // The depositor signs instead of the arbiter: only the arbiter may resolve.
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), extra_signatories: [test_depositor] },
  )
}

test fail_resolve_signed_by_beneficiary_not_arbiter() fail {
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), extra_signatories: [test_beneficiary] },
  )
}

test fail_resolve_no_signature() fail {
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), extra_signatories: [] },
  )
}

test fail_resolve_after_resolution_deadline() fail {
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), validity_range: interval.before(250) },
  )
}

test fail_resolve_interval_crosses_deadline() fail {
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), validity_range: interval.between(150, 250) },
  )
}

test fail_resolve_with_open_validity_range() fail {
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), validity_range: interval.after(50) },
  )
}

test fail_resolve_from_claim_pending() fail {
  // A pending claim must be challenged first; it cannot be resolved directly.
  run_resolve(disputable_datum(), resolve_to_b, valid_resolve_tx())
}

test fail_resolve_from_funded() fail {
  run_resolve(
    Datum { ..disputed_datum(), state: Funded },
    resolve_to_b,
    valid_resolve_tx(),
  )
}

test fail_resolve_negative_beneficiary_share() fail {
  // A negative share: the depositor is paid `principal + 1` and B nothing, so
  // ONLY `to_beneficiary >= 0` rejects it.
  run_resolve(
    disputed_datum(),
    -1,
    Transaction {
      ..valid_resolve_tx(),
      outputs: [payout(depositor_address(), 10_000_001)],
    },
  )
}

test fail_resolve_inflates_beneficiary_share() fail {
  // A share over the principal: B is paid `principal + 1` and A nothing, so the
  // remainder is negative and ONLY `to_depositor >= 0` rejects it.
  run_resolve(
    disputed_datum(),
    10_000_001,
    Transaction {
      ..valid_resolve_tx(),
      outputs: [payout(beneficiary_address(), 10_000_001)],
    },
  )
}

test fail_resolve_skims_principal() fail {
  // The depositor is underpaid by one unit: the split no longer conserves the
  // principal.
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction {
      ..valid_resolve_tx(),
      outputs: [
        payout(beneficiary_address(), resolve_to_b),
        payout(depositor_address(), 10_000_000 - resolve_to_b - 1),
      ],
    },
  )
}

test fail_resolve_same_address_single_output_double_counted() fail {
  // Payout and refund share an address. A single 7 ADA output (the remainder)
  // must NOT be counted for both the 3 ADA share and the 7 ADA remainder: only
  // requiring the full 10 ADA total rejects the leak.
  let d = Datum { ..disputed_datum(), payout_address: depositor_address() }
  let tx =
    Transaction {
      ..valid_resolve_tx(),
      outputs: [payout(depositor_address(), 10_000_000 - resolve_to_b)],
    }
      |> with_settings(False)
  run_resolve(d, resolve_to_b, tx)
}

test fail_resolve_without_burning_state_nft() fail {
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..valid_resolve_tx(), mint: zero },
  )
}

test fail_resolve_when_paused() fail {
  run_resolve(disputed_datum(), resolve_to_b, valid_resolve_tx() |> with_settings(True))
}

test resolve_blocked_when_paused_but_allowed_when_unpaused() {
  // The pause switch is the ONLY variable (ADR 0006): the same arbiter-signed
  // split, toggled by `pause_protocol`. Paused → REJECTED; unpaused → ALLOWED.
  !run_resolve(disputed_datum(), resolve_to_b, valid_resolve_tx() |> with_settings(True)) && run_resolve(
    disputed_datum(),
    resolve_to_b,
    valid_resolve_tx() |> with_settings(False),
  )
}

test fail_resolve_without_settings_reference() fail {
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction {
      ..placeholder,
      inputs: [disputed_input()],
      outputs: [
        payout(beneficiary_address(), resolve_to_b),
        payout(depositor_address(), 10_000_000 - resolve_to_b),
      ],
      mint: from_asset(test_policy_id, state_nft_name, -1),
      extra_signatories: [test_arbiter],
      validity_range: interval.before(150),
    },
  )
}

test fail_resolve_two_agreements_share_one_tx() fail {
  let second =
    Input {
      output_reference: mock_output_reference(6),
      output: Output {
        address: address.from_script(test_other_policy_id),
        value: from_lovelace(10_000_000) |> add(test_other_policy_id, state_nft_name, 1),
        datum: InlineDatum(disputed_datum()),
        reference_script: None,
      },
    }
  let tx = valid_resolve_tx()
  run_resolve(
    disputed_datum(),
    resolve_to_b,
    Transaction { ..tx, inputs: list.push(tx.inputs, second) },
  )
}

// ---- ExpireDispute (spend) ---------------------------------------------------

/// A valid ExpireDispute: the resolution deadline (200) has passed, the full
/// principal returns to the depositor, the state NFT is burned, protocol live.
fn valid_expire_dispute_tx() -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [disputed_input()],
    outputs: [payout(depositor_address(), 10_000_000)],
    mint: from_asset(test_policy_id, state_nft_name, -1),
    validity_range: interval.after(201),
  }
    |> with_settings(False)
}

fn run_expire_dispute(datum: Datum, tx: Transaction) -> Bool {
  garantia.spend(
    mock_output_reference(0),
    test_settings_policy,
    test_settings_token_name,
    Some(datum),
    ExpireDispute,
    mock_output_reference(5),
    tx,
  )
}

test success_expire_dispute_refunds_depositor_after_deadline() {
  run_expire_dispute(disputed_datum(), valid_expire_dispute_tx())
}

test fail_expire_dispute_exactly_at_deadline() fail {
  // Lower bound == resolution_deadline: that instant still belongs to the
  // resolve window, so the arbiter could still resolve — no refund yet.
  run_expire_dispute(
    disputed_datum(),
    Transaction { ..valid_expire_dispute_tx(), validity_range: interval.after(200) },
  )
}

test fail_expire_dispute_before_deadline() fail {
  run_expire_dispute(
    disputed_datum(),
    Transaction { ..valid_expire_dispute_tx(), validity_range: interval.after(100) },
  )
}

test fail_expire_dispute_interval_crosses_deadline() fail {
  run_expire_dispute(
    disputed_datum(),
    Transaction { ..valid_expire_dispute_tx(), validity_range: interval.between(150, 250) },
  )
}

test fail_expire_dispute_with_open_validity_range() fail {
  run_expire_dispute(
    disputed_datum(),
    Transaction { ..valid_expire_dispute_tx(), validity_range: interval.everything },
  )
}

test fail_expire_dispute_from_claim_pending() fail {
  // An unchallenged pending claim must not refund through the dispute-expiry path.
  run_expire_dispute(disputable_datum(), valid_expire_dispute_tx())
}

test fail_expire_dispute_from_funded() fail {
  run_expire_dispute(
    Datum { ..disputed_datum(), state: Funded },
    valid_expire_dispute_tx(),
  )
}

test fail_expire_dispute_partial_refund() fail {
  run_expire_dispute(
    disputed_datum(),
    Transaction {
      ..valid_expire_dispute_tx(),
      outputs: [payout(depositor_address(), 9_999_999)],
    },
  )
}

test fail_expire_dispute_refund_to_operator_even_when_signed() fail {
  // The principal must go to `refund_address`, not to a signing operator.
  let operator = address.from_verification_key(test_operator)
  run_expire_dispute(
    disputed_datum(),
    Transaction {
      ..valid_expire_dispute_tx(),
      outputs: [payout(operator, 10_000_000)],
      extra_signatories: [test_operator],
    },
  )
}

test fail_expire_dispute_without_burning_state_nft() fail {
  run_expire_dispute(
    disputed_datum(),
    Transaction { ..valid_expire_dispute_tx(), mint: zero },
  )
}

test fail_expire_dispute_when_paused() fail {
  run_expire_dispute(disputed_datum(), valid_expire_dispute_tx() |> with_settings(True))
}

test fail_expire_dispute_without_settings_reference() fail {
  run_expire_dispute(
    disputed_datum(),
    Transaction {
      ..placeholder,
      inputs: [disputed_input()],
      outputs: [payout(depositor_address(), 10_000_000)],
      mint: from_asset(test_policy_id, state_nft_name, -1),
      validity_range: interval.after(201),
    },
  )
}

test fail_expire_dispute_two_agreements_share_one_tx() fail {
  let second =
    Input {
      output_reference: mock_output_reference(6),
      output: Output {
        address: address.from_script(test_other_policy_id),
        value: from_lovelace(10_000_000) |> add(test_other_policy_id, state_nft_name, 1),
        datum: InlineDatum(disputed_datum()),
        reference_script: None,
      },
    }
  let tx = valid_expire_dispute_tx()
  run_expire_dispute(
    disputed_datum(),
    Transaction { ..tx, inputs: list.push(tx.inputs, second) },
  )
}
