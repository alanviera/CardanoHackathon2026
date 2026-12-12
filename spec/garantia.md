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
`pause_protocol` flag is `true`, no payout or refund is released (ADR 0006).

**Implemented in V1:** `Fund` and `ExpireUnclaimed` (the happy path — deposit
and refund-on-expiry). The remaining lifecycle actions (`MutualSettle`,
`FileClaim`, `Challenge`, `FinalizeClaim`, `ResolveDispute`, `ExpireDispute`)
are declared in the redeemer and stay fail-closed in the spend validator until
later tickets.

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

Spend: `MutualSettle | FileClaim | Challenge | FinalizeClaim | ResolveDispute |
ExpireUnclaimed | ExpireDispute`. Mint (`StateMintAction`): `MintState | BurnState`.
`Fund` is validated by the mint policy, not the spend, so it is not a spend redeemer.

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
7. **Pause.** While `pause_protocol` is `true`, no refund or payout is released
   (ADR 0006).

## Non-goals (V1)

- The claim / dispute / arbitration path (filed as later tickets).
- A price oracle or fiat valuation; the principal is a fixed native amount (ADR 0005).
- Recovering funds sent to the script address without a valid state NFT.
