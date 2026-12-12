// Agreements the user has created/funded, persisted in the browser's
// localStorage (no backend/DB — spec Out of Scope). Only PUBLIC chain data is
// stored: the seed UTxO and the public terms. BigInt principalUnits is kept as
// a decimal string so it round-trips through JSON. The seed is required to
// re-derive the script address for the detail view.
import type { AgreementTerms, SeedUtxo } from "../../src/contract.js";

const KEY = "garantia.agreements.v1";

export type StoredAgreement = {
  /** Local label + creation time, for the list. */
  createdAt: number;
  seedUtxo: SeedUtxo;
  terms: AgreementTerms;
  /** The fund tx hash once submitted, if any. */
  fundTxHash?: string;
  /** Local record of the simulated A/B acceptance. */
  acceptedA: boolean;
  acceptedB: boolean;
};

type Serialized = Omit<StoredAgreement, "terms"> & {
  terms: Omit<AgreementTerms, "principalUnits"> & { principalUnits: string };
};

function serialize(a: StoredAgreement): Serialized {
  return { ...a, terms: { ...a.terms, principalUnits: a.terms.principalUnits.toString() } };
}

function deserialize(s: Serialized): StoredAgreement {
  return { ...s, terms: { ...s.terms, principalUnits: BigInt(s.terms.principalUnits) } };
}

export function loadAgreements(): StoredAgreement[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    return (JSON.parse(raw) as Serialized[]).map(deserialize);
  } catch {
    return [];
  }
}

export function saveAgreements(list: StoredAgreement[]): void {
  localStorage.setItem(KEY, JSON.stringify(list.map(serialize)));
}

export function upsertAgreement(a: StoredAgreement): StoredAgreement[] {
  const list = loadAgreements();
  const i = list.findIndex((x) => x.terms.agreementId === a.terms.agreementId);
  if (i >= 0) list[i] = a;
  else list.unshift(a);
  saveAgreements(list);
  return list;
}

/** Export the stored agreements as a JSON string (for backup / handoff). */
export function exportAgreements(): string {
  return JSON.stringify(loadAgreements().map(serialize), null, 2);
}

/** Import agreements from a JSON string, merging by agreement id. */
export function importAgreements(json: string): StoredAgreement[] {
  const parsed = (JSON.parse(json) as Serialized[]).map(deserialize);
  let list = loadAgreements();
  for (const a of parsed) {
    const i = list.findIndex((x) => x.terms.agreementId === a.terms.agreementId);
    if (i >= 0) list[i] = a;
    else list = [a, ...list];
  }
  saveAgreements(list);
  return list;
}
