# Garantia protocol

> Prefinanced contractual-guarantee agreement on Cardano. Source vocabulary:
> `GLOSSARY.md` and `docs/adr/0001–0006` at the repo root. This document is the
> human-readable statement of intent the `garantia` validator is reviewed
> against. See the parent spec (issue #12) for the full product rationale.

## Overview

A **depositor** (A) locks the **principal** — a fixed amount of a single asset —
at the `garantia` script address, under rules both A and the **beneficiary** (B)
accept before funding. Disbursement happens by **spending** that UTxO under the
validator's rules, never by an application key (ADR 0001). A one-shot **state
NFT** marks the single authentic state of each **agreement** (ADR 0003).

The protocol is gated by a contracts-library **Settings** instance: while its
`pause_protocol` flag is `true`, no spend transition releases value (ADR 0006).
See [Pause (safety switch)](#pause-safety-switch) below.

**Implemented:** `Fund` (mint), `ExpireUnclaimed`, `FileClaim` (2/3 quorum →
CLAIM_PENDING), `FinalizeClaim` (payout after the challenge window → PAID),
`MutualSettle` (A and B co-sign a split → terminal) and the dispute/arbitration
path: `Challenge` (A disputes within the challenge window → DISPUTED),
`ResolveDispute` (the arbiter settles with a bounded split → PAID) and
`ExpireDispute` (refund A if the arbiter does not resolve in time → REFUNDED).
Every lifecycle action is now enforced by the validator.

## Actors

| Actor        | Role                                                                          |
|--------------|-------------------------------------------------------------------------------|
| Depositor (A)| Funds the agreement; recovers the principal on expiry; may challenge a claim. |
| Beneficiary (B)| May file a claim to be paid on a proven breach.                             |
| Certifier    | One of three independent keys; a 2/3 quorum attests a claim (ADR 0002).       |
| Arbiter      | Pre-accepted third party who resolves a dispute with a bounded split.         |
| Operator     | Owns the Settings instance; proposes/applies `pause_protocol`. No payout key. |

## Assets

- **State NFT**: a single token minted one-shot when funding. Its policy id is
  the hash of `garantia` applied to its parameters — the same hash as the spend
  script's address credential, so the spend recognises the authentic state
  through the input's own script credential, with no extra policy-id parameter.
- **Principal**: a fixed amount of a single `asset_id` (ADA, or policy id +
  asset name), locked at the script address next to the state NFT (ADR 0005).

## Validator: `garantia`

One validator exposing a `mint` purpose (the state NFT policy and the `Fund`
transition) and a `spend` purpose (the lifecycle).

### Parameters

- `utxo_ref: OutputReference` — the UTxO spent when minting, making the state
  NFT one-shot and unique.
- `settings_policy: PolicyId`, `settings_token_name: AssetName` — the Settings
  instance this agreement is gated by.

### Datum

The agreement's public parameters (no PII): `version`, `agreement_id`,
`terms_hash`, `depositor_credential`, `beneficiary_credential`,
`refund_address`, `payout_address`, `asset_id`, `principal_units`,
`oracle_keys` (three distinct), `threshold` (2), `arbiter_key`, `due_at`,
`claim_deadline`, `challenge_period`, `resolution_deadline`, `state`,
`claim_amount`, `evidence_commitment`, `claim_nonce`, `claim_at`. Addresses and
credentials are fixed at funding and never change.

### Redeemer

Spend: `MutualSettle { to_beneficiary } | FileClaim | Challenge | FinalizeClaim
| ResolveDispute { to_beneficiary } | ExpireUnclaimed | ExpireDispute`. Mint
(`StateMintAction`): `MintState | BurnState`. `Fund` is validated by the mint
policy, not the spend, so it is not a spend redeemer. `MutualSettle` and
`ResolveDispute` each carry `to_beneficiary`: the beneficiary's share of the
principal (the remainder goes to the depositor).

## Transactions

### Fund (validated by the mint policy, `MintState`)

| Part    | Content                                                                         |
|---------|---------------------------------------------------------------------------------|
| Inputs  | The parameterised `utxo_ref` (one-shot seed), spent by the depositor.           |
| Mint    | `+1` state NFT under `garantia(utxo_ref, settings…)`, redeemer `MintState`.     |
| Outputs | Exactly one output at the script's own address, carrying the state NFT, a FUNDED datum, and EXACTLY `principal_units` of `asset_id`. |

Sending funds to the script address does **not** run the spend validator, so
initialisation is enforced here.

### ExpireUnclaimed (spend)

| Part    | Content                                                                         |
|---------|---------------------------------------------------------------------------------|
| Inputs  | The state UTxO (the only script input in the tx — ADR 0003).                    |
| Mint    | `-1` state NFT under the agreement's policy, redeemer `BurnState`.              |
| Outputs | The full `principal_units` of `asset_id` back to `refund_address`.              |
| Validity| The whole validity interval is strictly after `claim_deadline`.                 |
| Ref.    | The Settings UTxO; the protocol must not be paused.                             |

Result: REFUNDED.

### MutualSettle (spend)

A and B close the agreement of their own accord, with a split both co-sign — no
third party, no certifiers, no deadline (ADR 0001).

| Part    | Content                                                                         |
|---------|---------------------------------------------------------------------------------|
| Inputs  | The state UTxO (the only script input in the tx — ADR 0003).                    |
| Signers | BOTH `depositor_credential` (A) and `beneficiary_credential` (B) (required-signers). |
| Mint    | `-1` state NFT under the agreement's policy, redeemer `BurnState`.              |
| Redeemer| `MutualSettle { to_beneficiary }`, with `0 ≤ to_beneficiary ≤ principal_units`. |
| Outputs | `to_beneficiary` of `asset_id` to `payout_address` (B); the remainder (`principal_units - to_beneficiary`) to `refund_address` (A). Together EXACTLY the principal — no skim, no inflation. |
| State   | Allowed from a live state (FUNDED or CLAIM_PENDING); never from a terminal one. |
| Ref.    | The Settings UTxO; the protocol must not be paused.                             |

Result: terminal (PAID/REFUNDED, per the split). The remainder is fixed from the
principal, so the split conserves it by construction; both shares are
non-negative. When `payout_address == refund_address`, a single output of the
whole principal satisfies both halves (no double count).

### Challenge (spend)

The depositor (A) disputes a pending claim within the challenge window. A
**continuing-output** transition — it moves no funds — so unlike every other
spend branch it is **not** gated by the pause flag (the Settings reference input
is still required, since `protocol_settings.read` runs for every branch).

| Part    | Content                                                                         |
|---------|---------------------------------------------------------------------------------|
| Inputs  | The state UTxO (the only script input in the tx — ADR 0003).                    |
| Signers | `depositor_credential` (A) (required-signers).                                  |
| Mint    | None: the state NFT neither mints nor burns — it continues.                     |
| Outputs | Exactly one continuing output at the script's own address, carrying the same state NFT and EXACTLY `principal_units` of `asset_id`, with an inline datum equal to the input datum with ONLY `state` changed to DISPUTED. |
| Validity| The whole validity interval ends at or before `claim_deadline + challenge_period` (the window end instant still belongs to the window `[claim_deadline, claim_deadline + challenge_period]`). |
| State   | From CLAIM_PENDING only.                                                        |

Result: DISPUTED. The ordinary payout (`FinalizeClaim`) is now blocked; the
decision passes to the arbiter.

### ResolveDispute (spend)

The pre-accepted arbiter settles a dispute with a bounded split, authorised by
their signature (ADR 0002), not by A+B.

| Part    | Content                                                                         |
|---------|---------------------------------------------------------------------------------|
| Inputs  | The state UTxO (the only script input in the tx — ADR 0003).                    |
| Signers | `arbiter_key` (required-signers).                                               |
| Mint    | `-1` state NFT under the agreement's policy, redeemer `BurnState`.              |
| Redeemer| `ResolveDispute { to_beneficiary }`, with `0 ≤ to_beneficiary ≤ principal_units`. |
| Outputs | `to_beneficiary` of `asset_id` to `payout_address` (B); the remainder to `refund_address` (A). Together EXACTLY the principal — no skim, no inflation. |
| Validity| The whole validity interval ends at or before `resolution_deadline` (the deadline instant still belongs to the resolve window). |
| State   | From DISPUTED only.                                                             |
| Ref.    | The Settings UTxO; the protocol must not be paused.                             |

Result: terminal (PAID). The split is bounded by the principal, not by the
beneficiary's recorded `claim_amount` — the arbiter may award any amount in
`[0, principal_units]`. When `payout_address == refund_address`, a single output
of the whole principal satisfies both halves (no double count).

### ExpireDispute (spend)

The arbiter failed to resolve before `resolution_deadline`, so the principal is
returned to the depositor (ADR 0004). Mirrors `ExpireUnclaimed`, but from
DISPUTED and timed against the resolution deadline.

| Part    | Content                                                                         |
|---------|---------------------------------------------------------------------------------|
| Inputs  | The state UTxO (the only script input in the tx — ADR 0003).                    |
| Mint    | `-1` state NFT under the agreement's policy, redeemer `BurnState`.              |
| Outputs | The full `principal_units` of `asset_id` back to `refund_address`.              |
| Validity| The whole validity interval is strictly after `resolution_deadline`.            |
| State   | From DISPUTED only.                                                             |
| Ref.    | The Settings UTxO; the protocol must not be paused.                             |

Result: REFUNDED. Permissionless, like `ExpireUnclaimed`. The
`resolution_deadline` instant belongs to the resolve window, so a timely
`ResolveDispute` can never overlap this branch.

## Pause (safety switch)

The mandatory ContractsLibrary integration (ADR 0006). Every **spend** branch
reads the Settings UTxO as a **reference input**, and every value-moving branch
— plus `FileClaim`, which releases no funds but is gated too (a deliberate
tightening) — requires `!pause_protocol`, so while the protocol is paused no
value leaves the script address: `ExpireUnclaimed`, `FileClaim`,
`FinalizeClaim`, `MutualSettle`, `ResolveDispute` and `ExpireDispute` are all
rejected. The one exception is `Challenge`, which moves no funds (CLAIM_PENDING
→ DISPUTED, the principal continues at the script address): it is not
pause-gated, but it still requires the Settings reference input, so it cannot be
used to skip the check on any value-moving transition. `Fund` is a **mint**, not
a spend, and is not
gated: pausing freezes the lifecycle of funded agreements, it does not forbid new
deposits.

- **Fail-closed on a missing reference.** A spend that omits the Settings
  reference input is rejected (`protocol_settings.read` finds no Settings UTxO) —
  this holds for EVERY branch, `Challenge` included, so the pause check can never
  be skipped by simply leaving Settings out.
- **One protocol-wide instance.** The agreement is parameterised by the Settings
  policy id + token name, and the off-chain `just pause` / `just unpause` drive
  that **same** instance (persisted in `off-chain/settings.json`). Changing the
  flag is two transactions — `propose` writes the new value, `apply` makes it
  current once the proposal's validity window (plus `applyDelay`) has elapsed —
  so a pause is not instant: via `just pause` on a public network it takes on the
  order of three minutes to take effect.

> **Note on ADR 0006 wording.** ADR 0006 phrases the switch as "rechaza liberar
> fondos" (refuses to release funds). The gate is applied to `FileClaim` too,
> which releases no funds (it only moves FUNDED → CLAIM_PENDING) — a deliberate
> tightening. `Challenge` is the single exception: it likewise moves no funds
> (CLAIM_PENDING → DISPUTED) but is intentionally LEFT UNGATED, so the depositor
> can always dispute a claim even while the protocol is paused. The invariant
> that actually matters — *no value leaves the script address while paused* —
> holds, because every value-moving branch is gated. This is intentional and
> need not change the validator.

**Demonstrated by.** On-chain: the Aiken tests `fail_finalize_when_paused`,
`finalize_blocked_when_paused_but_allowed_when_unpaused` and
`mutual_settle_blocked_when_paused_but_allowed_when_unpaused` (and the matching
`fail_*_when_paused` / `fail_*_without_settings_reference` cases for the other
spend branches). End-to-end: a Yaci-devnet integration test funds an agreement,
files a 2/3 claim, **pauses** the protocol and shows `FinalizeClaim` rejected
with the full principal still locked, then **unpauses** and shows the same
`FinalizeClaim` paying the beneficiary and refunding the remainder.

**Dispute path.** On-chain: the Aiken `success_challenge_*` / `fail_challenge_*`,
`success_resolve_*` / `fail_resolve_*` (including
`resolve_blocked_when_paused_but_allowed_when_unpaused`) and
`success_expire_dispute_*` / `fail_expire_dispute_*` tests. End-to-end: two
Yaci-devnet scenarios — fund → file claim → **challenge** → **resolve** with a
split (PAID), and fund → file claim → **challenge** → **expire** the dispute
(REFUNDED) — each with a separate arbiter wallet that co-signs the resolution.

## Invariants

1. **On-chain settlement.** Value leaves the script address only by spending the
   UTxO under the validator's rules; no application key can redirect it (ADR 0001).
2. **Exact principal at funding.** The funded output locks exactly
   `principal_units` of `asset_id`, no more, no less; `principal_units > 0`.
3. **Single authentic state.** At most one state NFT per agreement (one-shot);
   REFUNDED burns it.
4. **One agreement per transaction.** A spend has exactly one script input, which
   closes double satisfaction (a single payout output cannot satisfy two
   agreements — ADR 0003).
5. **Time by validity interval.** Deadlines are evaluated against the Cardano
   transaction validity interval, never a frontend timestamp (bounds
   non-overlapping: the `claim_deadline` instant belongs to the claim window, so
   `ExpireUnclaimed` requires the interval to start strictly after it).
6. **Asset identity.** `asset_id` keeps both policy id and asset name, so a
   same-named token under another policy id is rejected.
7. **Pause.** While `pause_protocol` is `true`, no value leaves the script
   address: every value-moving spend — and `FileClaim`, which releases no funds
   but is gated too — is rejected (`ExpireUnclaimed`, `FileClaim`,
   `FinalizeClaim`, `MutualSettle`, `ResolveDispute`, `ExpireDispute`).
   `Challenge` moves no funds and is intentionally not gated.
   Each spend reads the Settings UTxO as a reference input and fails closed if it
   is absent — `Challenge` included (ADR 0006). See [Pause](#pause-safety-switch).

## Trust assumptions & known limitations

The depositor composes the **entire** datum at funding; the mint policy checks only
the one-shot seed, a single state NFT, `state == Funded`, `principal_units > 0` and
the exact principal locked. It does **not** validate the credentials, `oracle_keys`,
`arbiter_key` or the deadline ordering. The trust anchor is the **off-chain terms
acceptance**: both parties accept the canonical terms (whose hash is `terms_hash`)
*before* relying on the agreement, exactly as they already must for `oracle_keys`
and the party credentials. The dispute path extends this accepted set with
`arbiter_key`, `challenge_period` and `resolution_deadline`, so a beneficiary must
verify, before accepting, that:

- `arbiter_key` is a genuinely independent third party (not the depositor or the
  beneficiary) — otherwise a depositor who is their own arbiter could `ResolveDispute`
  a challenged claim back to themselves;
- `resolution_deadline` falls **after** the challenge window end
  (`claim_deadline + challenge_period`) — otherwise a challenged claim can only ever
  `ExpireDispute` into a depositor refund, never resolve for the beneficiary;
- the `oracle_keys` are the three independent certifiers they expect.

A diligent beneficiary rejecting bad terms is the same guarantee the protocol already
relies on for the rest of the datum. A future hardening could add these as mint-time
checks.

Other known limitations (V1):

- **ADA-principal floor.** An ADA principal must be ≥ ~5 ₳: the state output's
  lovelace *is* the principal and must cover the min-UTxO of an NFT-bearing output
  with the full inline datum (larger again in `CLAIM_PENDING`). The off-chain builder
  rejects anything lower. Native-asset principals are unaffected and recommended.
- **Pause vs. the resolution deadline.** `ResolveDispute` and `ExpireDispute` are
  pause-gated but `resolution_deadline` is absolute, so a pause outlasting it leaves
  only the (conservative) `ExpireDispute` refund once unpaused — consistent with
  ADR 0004's refund-on-expiry stance.
- **Explicit validity bounds.** On a public network, callers should pass explicit
  transaction validity bounds; the convenience defaults assume sane, near-future
  deadlines.
- **Minimum share.** A `ResolveDispute`/`MutualSettle` ADA share below the ledger
  min-UTxO is unbuildable; award native-asset splits or shares above the minimum.
- **Staking credential.** A continuing output's stake credential is not pinned (only
  its payment credential and datum are), so `Challenge`/`FileClaim` could re-point the
  locked principal's staking; this moves no principal.

## Non-goals (V1)

- A price oracle or fiat valuation; the principal is a fixed native amount (ADR 0005).
- Recovering funds sent to the script address without a valid state NFT.
