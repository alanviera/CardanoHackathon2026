# Garantía contractual prefinanciada — Cardano DevX Hackathon 2026

**Equipo RidiaDevs** — [alanviera](https://github.com/alanviera) · [RicardoNigrelli](https://github.com/RicardoNigrelli).
Red de entrega: **preprod** (testnet). Sin mainnet, sin dinero real.

A **prefinanced contractual guarantee** on Cardano. A depositor locks their *own*
funds in a smart contract that returns them, or indemnifies a beneficiary, under
rules enforced **on-chain** — a 2-of-3 certifier quorum, a depositor challenge
window, and a pre-accepted arbiter. **The application holds no key and can never
move the principal**; only the validator's rules can. This is a guarantee
(depositor-funded escrow with verifiable rules), **not** a surety or insurance.

Reference case: a tenant (A) funds a rental guarantee; the landlord (B) is the
beneficiary; three independent certifiers attest missed payments (2 of 3); an
arbiter resolves disputes. The fiat on-ramp and the peso payments are **simulated
and labelled as such** — the on-chain guarantee is real.

---

## The business, in plain words

**The problem.** In Argentina a tenant must hand over a rental guarantee to sign a
lease. A traditional guarantee company keeps 100 % of what it charges: at the
end of the contract **nothing comes back**. With us the tenant gets **90 % back**;
10 % covers costs.

**The money circuit.** The tenant never needs to know about crypto. Any bank,
card or wallet is just the door in and out; what matters is that **every month
the payment passes through the contract on Cardano**. That leaves a public,
verifiable payment record, and it is what the landlord's claim (2 months unpaid
in a row, attested by 2 of 3 certifiers) is checked against.

```mermaid
flowchart LR
  B["Tenant's bank, card<br/>or wallet (any)"] --> R["Regulated payment partner<br/>converts to digital dollars"]
  R --> C["Guarantee contract<br/>on Cardano"]
  C -->|"every month: rent<br/>+ on-chain payment record"| L["Landlord's bank<br/>(pesos or dollars)"]
  C -->|"end of lease, all paid:<br/>90 % back"| T["Tenant"]
  C -->|"2 months unpaid in a row,<br/>2 of 3 certifiers"| L
```

**One typical contract** (2-room flat in Buenos Aires, 24 months):

| | USD |
|---|---|
| Monthly rent | 500 ¹ |
| Guarantee (3 months of rent, paid once) | 1,500 |
| Costs, 10 % (platform 4 · real-estate agency 2 · verification 2 · fiat conversion 1.6 · network 0.4) ⁴ | 150 |
| **Back to the tenant at the end** | **1,350** |
| Platform revenue per contract (4 %) ⁴ | 60 |
| Rent that passes through the contract in 24 months | 12,000 |

**Market size (Argentina).**

| Step | Figure | Basis |
|---|---|---|
| Households that rent | ~3.2 million | 20.7 % of households (INDEC, 2022) ² ³ |
| New leases per year | ~1.6 million | Most leases last 2 years ¹ |
| Of those, ask for a guarantee | ~1.28 million / year (~107,000 / month) | **Assumption:** 80 % |

**What it could move** (own calculation from the table above; adoption rates are assumptions):

| Share of guarantees we capture | Contracts / year | Platform revenue / year | Dollars locked on Cardano ⁵ | Rent passing through Cardano / year |
|---|---|---|---|---|
| 0.5 % | 6,400 | USD 384,000 (32,000 / month) | USD 17 M | USD 77 M |
| 2 % | 25,600 | USD 1.5 M (128,000 / month) | USD 69 M | USD 307 M |
| 5 % | 64,000 | USD 3.8 M (320,000 / month) | USD 173 M | USD 768 M |

For scale: all stablecoins on Cardano today add up to about **USD 55 M** ⁶. At a
2 % share, this one product would lock more dollars on Cardano than exist on it
today, and they are locked for real use, months at a time.

**Who pays and why.** The tenant pays the guarantee once, as they already do
today, but gets 90 % back. Real-estate agencies are the sales channel and earn
their 2 %. The landlord gets a monthly payment record and a fast, rule-based
claim instead of a 6–18-month eviction trial ⁷.

**Where it works.** Argentina first: leases can be agreed in any currency since
DNU 70/2023, one in four CABA listings is already in dollars ¹, and crypto use is
high (19.8 % of the population) ⁸. Next candidates are other Latin American
markets with dollarised rents and costly guarantees; Brazil already has a large
rental-guarantee market (QuintoAndar's "Fiança" in 70+ cities) ⁹. Those are
**hypotheses to validate**, not measured demand.

**Honest risks.** No mass on-ramp in Argentina delivers stablecoins on the
Cardano network yet (a regulated partner is needed); the fee split is an example;
legally this is a guarantee deposit, not insurance.

<sub>¹ [Encuesta Nacional Inquilina / CEPA / IDECBA via Chequeado, 2026](https://chequeado.com/el-explicador/alquileres-en-argentina-que-paso-con-los-precios-y-la-oferta-despues-de-la-derogacion-de-la-ley/) — 2-room CABA rent ≈ USD 506 (Q2 2026); dollar listings 25–28 % ([IDECBA](https://www.estadisticaciudad.gob.ar/eyc/wp-content/uploads/2026/08/ir_2026_2049.pdf)); 71 % of leases last 2 years ([Mercado](https://mercado.com.ar/economia-y-politica/encuesta-inquilina-2026-mas-hogares-se-endeudan-y-se-acortan-contratos-de-alquiler)).
² [INDEC 2022 via Infobae](https://www.infobae.com/economia/2023/05/05/pese-a-la-crisis-de-oferta-hay-219000-personas-mas-alquilando-una-vivienda-en-el-pais/). ³ Absolute count is our own calculation from census shares ([Unidiversidad](https://www.unidiversidad.com.ar/radiografia-de-la-vivienda-argentina-cada-vez-mas-personas-que-viven-en-casas-alquiladas), [Forbes AR](https://www.forbesargentina.com/negocios/argentinos-propietarios-inquilinos-millon-personas-acceso-vivienda-propia-n104008)).
⁴ Example split, a hypothesis. ⁵ 90 % of each guarantee, contracts active over 2 years.
⁶ [DefiLlama, Cardano stablecoins](https://defillama.com/stablecoins/cardano) (06/12/2026). ⁷ Practitioner estimate, not judicial statistics.
⁸ [Chainalysis via iProfesional](https://www.iprofesional.com/negocios/437829-que-puesto-ocupa-argentina-uso-bitcoin-y-dolar-digital-internacional) (04/09/2026). ⁹ [QuintoAndar](https://www.quintoandar.com.br/guias/?p=2437351).</sub>

---

## Quick start (reproducible)

Requires [`just`](https://just.systems), [Aiken](https://aiken-lang.org),
Node 22+ and Docker (for the local devnet). From the repo root:

```bash
just build    # on-chain (Aiken) first → writes the CIP-57 blueprint; then off-chain (MeshJS)
just test     # builds the blueprint, runs on-chain unit tests + off-chain tests
just test-integration   # spins up a local Yaci devnet, runs the end-to-end tests, tears it down
```

`just test-on-chain` runs the validator's own adversarial test suite (dozens of
`fail` cases: single-signature claims, inexact deposits, wrong signers, expiry
boundary conditions, double-spends, paused payouts, …). `just test-integration`
runs the full lifecycle on a real local chain.

### Valid case *and* rejected case (required)

The Yaci end-to-end suite (`just test-integration`) exercises, on a real devnet:

- **Fund → expire → refund** — the depositor recovers the full principal after the claim deadline.
- **Fund → file a 2-of-3 claim → finalize** — the beneficiary is paid and the remainder refunded.
- **Pause blocks finalize (rejected)** — with the contracts-library `pause_protocol` on, finalizing is **rejected**; unpausing lets it through. This is the required *rejected* path, enforced on-chain.
- **Mutual settlement** — A and B co-sign an agreed split.

The on-chain suite additionally proves the *rejected* cases in isolation (e.g. a
claim with a single signature instead of 2-of-3 is refused).

---

## Frontend (against preprod, one command)

```bash
just frontend          # = just -f off-chain/Justfile frontend  → Vite dev server on http://localhost:5173
```

- **`http://localhost:5173/`** opens the **landing page** (ES/EN/PT): what the
  product is, where your deposit goes, and a simulator. Its buttons open the app.
- **`http://localhost:5173/app/`** opens the **guided demo**: an accessible, three-language
  (ES/EN/PT) product walkthrough with **sample data**. It is a **mockup** — fiat
  payments, identity and non-payment checks are **simulated and labelled**
  ("datos de ejemplo" / "simulado"). It needs **no provider key**. Its wallet
  buttons ("Ingresar con Eternl/Lace" and the "Billetera → Conectar" dialog) are
  **also simulated**: they never open the extension, and the address shown is a
  placeholder.
- **`CADENA=1`** in `.env.local` (then restart `just frontend`) adds the **"En la
  cadena"** switch to the app bar. It opens the **real on-chain path**: connect a
  CIP-30 wallet (Eternl, Lace, …) on **preprod**, set the terms, and **fund a real
  agreement** via MeshJS. The app signs with *your* wallet; it holds no key.
  This tab ("En la cadena") is the **only** place a wallet is really
  connected. A dApp cannot switch a wallet's network (CIP-30), so **set the
  wallet to preprod before connecting** (Lace: Settings → Network → Preprod;
  Eternl: use a Pre-Production account). The app shows the wallet's network but
  does not block mainnet and cannot tell preprod from preview (both report
  network id 0); on the wrong network, transactions fail when built or submitted.

### Configuration (`.env.example` → `.env.local`)

The real path needs an external Cardano **data provider** for preprod. Copy
[`.env.example`](.env.example) to `.env.local` and set one:

```
CARDANO_NETWORK=preprod
PROVIDER=demeter          # default; demeter | blockfrost | koios
DEMETER_API_KEY=...       # free preprod key from https://demeter.run (same key the off-chain CLI uses)
# or BLOCKFROST_PROJECT_ID=preprod...   (https://blockfrost.io)
# or PROVIDER=koios                     (public tier, no key; optional KOIOS_TOKEN from https://koios.rest)
```

Only these **public** values are bundled. Secrets (role mnemonics) live in
`off-chain/.env` (git-ignored) and are **never** read or shipped to the browser.
The ADA principal has a **2 ₳ minimum** (the state-NFT output must cover the
ledger's min-ADA).

---

## How it works (on-chain)

One agreement = one UTxO at a parameterised script address, carrying a unique
**state NFT** (a one-shot minting policy, parameterised by the seed UTxO it
consumes) and an inline datum with the terms and lifecycle `state`. Transitions
are redeemers on the spend validator:

| Redeemer | Who | Effect |
|---|---|---|
| `Fund` (mint) | depositor | Locks the exact principal + mints the state NFT → `Funded` |
| `FileClaim` | beneficiary + **2 of 3** certifiers | Records the attested claim → `ClaimPending` |
| `Challenge` | depositor (within the challenge window) | Disputes a pending claim → `Disputed` |
| `FinalizeClaim` | anyone, after the challenge window, if not disputed | Pays the beneficiary, refunds the remainder → `Paid` |
| `ResolveDispute` | the pre-accepted arbiter | Bounded split of the principal → terminal |
| `ExpireUnclaimed` | anyone, after the claim deadline, no claim | Refunds the depositor → `Refunded` |
| `ExpireDispute` | anyone, after the resolution deadline | Refunds the depositor → `Refunded` |
| `MutualSettle` | A **and** B (co-signed) | Agreed split → terminal |

Certifier and party attestations are **transaction required-signers**
(`extra_signatories`, ADR 0002) — the signature *is* the attestation. No price
oracle: the principal is fixed in the asset's own units (ADR 0005). While the
contracts-library `pause_protocol` flag is on, no payout is released (ADR 0006).

Key design records: [`docs/adr/`](docs/adr/) · glossary: [`GLOSSARY.md`](GLOSSARY.md)
· full spec: [`spec/garantia.md`](spec/garantia.md).

### Inspect the validator

- Source: [`on-chain/validators/garantia.ak`](on-chain/validators/garantia.ak)
- Compiled CIP-57 blueprint: `blueprint/plutus.json` (after `just build`)
- Compiled validator hash (this commit, from `blueprint/plutus.json`): `375a919299c94c270bde9e3d8c23ed94cee23bf7b4e975ab67ac71f9`

---

## Deployment on preprod

The validator is **parameterised per agreement** (by the consumed seed UTxO and
the Settings instance), so each agreement has its *own* script address and state
NFT policy id, derived deterministically from its seed and the deployed Settings.
The six role wallets are real preprod wallets; **depositor A is faucet-funded**
with 10,000 tADA (faucet tx `692d467b2b222bc3e549de23e8a257e2768f40895d9f9b70f835581ff9514f03`,
UTxO `692d467b…#0`).

Deploy from the off-chain CLI. It reads the depositor mnemonic and a data
provider from `off-chain/.env` (git-ignored). Pick one provider — both are free:

```bash
# in off-chain/.env (with CARDANO_NETWORK=preprod), EITHER:
PROVIDER=koios                          # public Koios tier, no signup; optional KOIOS_TOKEN raises rate limits
# OR:
DEMETER_API_KEY=...                     # free preprod key: https://demeter.run

just -f off-chain/Justfile settings-init            # launch the contracts-library Settings (unpaused)
just -f off-chain/Justfile fund <lovelace> [secs]   # fund a real preprod agreement
just -f off-chain/Justfile expire                   # after the claim deadline: refund A, burn the state NFT
```

| Role | Preprod address |
|---|---|
| A — depositante | `addr_test1qrr77xm9fdygrsaekxs8xzkhen8wh0g0qd8c3jmrkgzctzuw2gmrt7yscu0pfrskv2t4sw54h63a9n8xtduepzr6tqrq09qqpq` |
| B — beneficiario | `addr_test1qpjqjchmrudutj2ffv6845cerpd0d35vm6qjel9leppzyl9rwwv890ev3ndhlfkhuyppnxq8p5xgkywdcqcw0w0vk00qrdex7w` |
| O1/O2/O3 — certificadores, R — árbitro | see `spec/garantia.md` |

### Live preprod transactions

Recorded on **preprod** on 2026-12-13 with the off-chain CLI of this repository
(`PROVIDER=koios`, no token), signed by depositor A. Validator blueprint hash
`375a919299c94c270bde9e3d8c23ed94cee23bf7b4e975ab67ac71f9`, parameterised per
agreement as described above.

**Agreement 1 — full lifecycle: Fund → ExpireUnclaimed (refund to A)**

| Step | Transaction | Block |
|---|---|---|
| Settings launch (contracts-library, unpaused) | [`3b432e98b65486d23fc13060090a689fa6dba856c8061ca5fcb7ddab6ed344c7`](https://preprod.cardanoscan.io/transaction/3b432e98b65486d23fc13060090a689fa6dba856c8061ca5fcb7ddab6ed344c7) | 5525095 |
| `Fund` — 10 tADA locked, state NFT minted | [`ace4c03129406449669247384764ac61ebd42f5bf0bcfc56884d4289ec445171`](https://preprod.cardanoscan.io/transaction/ace4c03129406449669247384764ac61ebd42f5bf0bcfc56884d4289ec445171) | 5525098 |
| `ExpireUnclaimed` — 10 tADA refunded to A, state NFT burned | [`bb2aca0613de5e3f96f670be37b185482d9885291ab7fc7492f69e59c812fb75`](https://preprod.cardanoscan.io/transaction/bb2aca0613de5e3f96f670be37b185482d9885291ab7fc7492f69e59c812fb75) | 5525105 |

- Agreement script address: `addr_test1wqhef5q5fws7t83u8rqndlw5nkcva24rn2zx7r5vt9z3jxg6237w8`
- State NFT policy id: `2f94d0144ba1e59e3c38c136fdd49db0ceaaa39a846f0e8c59451919`, asset name `garantia-state`
- Settings script address: `addr_test1wz0kpmy2klq052qyfkjfm8kde95dvk5yr6p239k06vfpmecfam5ee`
- Settings NFT policy id: `9f60ec8ab7c0fa28044da49d9ecdc968d65a841e82a896cfd3121de7`, asset name `settings`

**Agreement 2 — funded earlier the same day**

| Step | Transaction | Block |
|---|---|---|
| Role wallets funded by A (B, O1, O2, O3, R: 50 tADA each) | [`346dde054a4c422c0eed6c8278bfd54f98927377128a4d18ed63697f5460b737`](https://preprod.cardanoscan.io/transaction/346dde054a4c422c0eed6c8278bfd54f98927377128a4d18ed63697f5460b737) | 5524838 |
| Settings launch | [`bfbcdbab3c9ae1545309b291a80d59fb2d54030fbb9b90ab03350918f8daf4d1`](https://preprod.cardanoscan.io/transaction/bfbcdbab3c9ae1545309b291a80d59fb2d54030fbb9b90ab03350918f8daf4d1) | 5524839 |
| `Fund` — 10 tADA locked, state NFT minted | [`52953e58921cdaa53011c9d8c5add57c0bb6433475233a0a140ed0e5a74ba13b`](https://preprod.cardanoscan.io/transaction/52953e58921cdaa53011c9d8c5add57c0bb6433475233a0a140ed0e5a74ba13b) | 5524841 |

- Agreement script address: `addr_test1wqvxu9lkztfh73w2amlh9zwy6vyak8kc6rgrt8kf6m5v8fqkt74n7`
- State NFT policy id: `186e17f612d37f45caeeff7289c4d309db1ed8d0d0359ec9d6e8c3a4`, asset name `garantia-state`
- Settings script address: `addr_test1wptfuu37zhfj9py4enzuarp767yuqw7hu0mcwge5zymza0gjy9hgn`
- Settings NFT policy id: `569e723e15d3228495ccc5ce8c3ed789c03bd7e3f787233411362ebd`

The CLI covers `settings-init`, `pause`, `unpause`, `fund` and `expire`. The
claim, settlement and dispute transitions (`FileClaim`, `FinalizeClaim`,
`MutualSettle`, `Challenge`, `ResolveDispute`, `ExpireDispute`) are exercised
end-to-end on a local chain (`just test-integration`, 6/6 scenarios), not on
preprod.

---

## What is real vs simulated

- **Real (on-chain):** the validator and its rules; the state NFT; `Fund` and
  every lifecycle transition; the local Yaci end-to-end runs; the `CADENA=1`
  frontend path and the off-chain CLI against preprod.
- **Simulated (labelled sample data):** the guided demo's fiat on-ramp, peso/USD
  payments, tenant identity, non-payment detection, and its wallet sign-in /
  "Billetera" dialog (no extension is opened). These are product-vision
  mockups, never presented as real network activity.

## contracts-library (beta)

Agreements are gated by a **Settings** instance from IOG's
[contracts-library](https://github.com/input-output-hk/contracts-library): while
`pause_protocol` is `true`, no principal is released. The Settings validator
ships precompiled in `@contracts-library/meshjs` (not in `blueprint/plutus.json`).
It is pre-release and unaudited; its hashes may change between v0.x versions.

```bash
just -f off-chain/Justfile pause      # releasing funds now fails
just -f off-chain/Justfile unpause
```

## Pitch

Business model and profitability: [`docs/pitch.pdf`](docs/pitch.pdf).

---

## Repository layout

```
├── Justfile            # build / test / clean (aggregated); frontend (dev)
├── on-chain/           # Aiken validator (garantia) — produces blueprint/plutus.json
├── off-chain/          # MeshJS: contract builders, CLI recipes, web/ frontend
├── devnet/             # Yaci DevKit local chain
├── blueprint/          # CIP-57 Plutus blueprint
├── spec/ · docs/adr/ · GLOSSARY.md   # specification and decisions
```

Generated from [`cardano-init`](https://github.com/input-output-hk/cardano-init);
the first commit preserves the scaffold. Cardano™ is a trademark of the Cardano
Foundation; this is an independent project.
