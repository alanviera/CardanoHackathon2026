// Decode an agreement's FUNDED inline datum into the fields the detail view
// shows. contract.ts builds the datum (fundedDatumData) but exports no decoder,
// and it is off-limits to edit here, so this is the read-side counterpart kept
// in the web component. The field order mirrors fundedDatumData exactly, and
// the State constructor indices come from the on-chain blueprint
// (garantia/State): 0 Funded, 1 ClaimPending, 2 Disputed, 3 Paid, 4 Refunded.
import { deserializeDatum } from "@meshsdk/core";

type PlutusJson = {
  constructor?: number | bigint;
  fields?: PlutusJson[];
  int?: number | bigint;
  bytes?: string;
};

export type AgreementState =
  | "Funded"
  | "ClaimPending"
  | "Disputed"
  | "Paid"
  | "Refunded"
  | "Unknown";

const STATE_BY_INDEX: AgreementState[] = [
  "Funded",
  "ClaimPending",
  "Disputed",
  "Paid",
  "Refunded",
];

/** Plain-Spanish label and one-line meaning for an agreement state. */
export const STATE_LABEL: Record<AgreementState, { title: string; note: string }> = {
  Funded: { title: "Financiado", note: "El principal está bloqueado bajo las reglas." },
  ClaimPending: {
    title: "Reclamo pendiente",
    note: "Hay un reclamo certificado; corre la ventana de impugnación.",
  },
  Disputed: { title: "En disputa", note: "Se impugnó el reclamo; resuelve el árbitro." },
  Paid: { title: "Pagado", note: "Acuerdo cerrado: se pagó al beneficiario." },
  Refunded: { title: "Devuelto", note: "Acuerdo cerrado: se devolvió al depositante." },
  Unknown: { title: "Desconocido", note: "No se pudo interpretar el estado." },
};

function int(v: PlutusJson | undefined): number {
  return v?.int !== undefined ? Number(v.int) : 0;
}
function bytes(v: PlutusJson | undefined): string {
  return v?.bytes ?? "";
}

export type DecodedDatum = {
  version: number;
  agreementId: string;
  depositorCredential: string;
  beneficiaryCredential: string;
  arbiterKey: string;
  oracleKeys: string[];
  /** policy id + asset name (both empty for ADA). */
  asset: { policyId: string; assetName: string };
  principalUnits: bigint;
  dueAt: number;
  claimDeadline: number;
  challengePeriod: number;
  resolutionDeadline: number;
  state: AgreementState;
  claimAmount: bigint;
};

/** Decode the inline datum CBOR of a funded agreement UTxO. */
export function decodeAgreementDatum(datumCbor: string): DecodedDatum {
  const d = deserializeDatum<PlutusJson>(datumCbor);
  const f = d.fields ?? [];
  const asset = f[7]?.fields ?? [];
  const oracles = f[9]?.fields ?? [];
  const stateIdx = Number(f[16]?.constructor ?? -1);
  return {
    version: int(f[0]),
    agreementId: bytes(f[1]),
    depositorCredential: bytes(f[3]),
    beneficiaryCredential: bytes(f[4]),
    asset: { policyId: bytes(asset[0]), assetName: bytes(asset[1]) },
    principalUnits: BigInt(f[8]?.int ?? 0),
    oracleKeys: oracles.map(bytes),
    arbiterKey: bytes(f[11]),
    dueAt: int(f[12]),
    claimDeadline: int(f[13]),
    challengePeriod: int(f[14]),
    resolutionDeadline: int(f[15]),
    state: STATE_BY_INDEX[stateIdx] ?? "Unknown",
    claimAmount: BigInt(f[17]?.int ?? 0),
  };
}
