import { useEffect, useMemo, useState } from "react";

import { hasBundledBlueprint } from "../../src/contract.js";
import type { AgreementTerms } from "../../src/contract.js";
import { CARDANO_NETWORK, HAS_PROVIDER_KEY, IS_PREPROD, PROVIDER_LABEL, SHOW_CHAIN } from "./config.js";
import {
  buildTerms,
  makeContract,
  readAgreementState,
  reconstructAgreement,
  settingsStatus,
} from "./garantia.js";
import { STATE_LABEL, type DecodedDatum } from "./datum.js";
import { ROLE_ORDER, ROLES, type RoleId } from "./roles.js";
import {
  loadAgreements,
  type StoredAgreement,
  upsertAgreement,
  exportAgreements,
  importAgreements,
} from "./storage.js";
import { availableWallets, connectWallet, type ConnectedWallet } from "./wallet.js";
import { BrandKey, GuidedDemo, SCREENS, type ScreenId } from "./demo.js";
import { errorText, Spinner, toast, Toaster } from "./toast.js";

const BLUEPRINT_OK = hasBundledBlueprint();
// La app arranca como maqueta con datos ficticios. La pantalla técnica de
// Alan (billetera y depósito reales en preprod) solo se abre con CADENA=1
// en el entorno (.env.local), no desde la URL.

function ada(lovelace: bigint): string {
  return `${(Number(lovelace) / 1_000_000).toLocaleString("es-AR")} ₳`;
}
function shortHex(h: string, n = 8): string {
  return h.length <= n * 2 ? h : `${h.slice(0, n)}…${h.slice(-n)}`;
}
function fmtDate(ms: number): string {
  if (!ms) return "—";
  return new Date(ms).toLocaleString("es-AR");
}

// ── Banners ──────────────────────────────────────────────────────────────
function NetworkBanner() {
  return (
    <div className={`banner ${IS_PREPROD ? "banner-ok" : "banner-warn"}`}>
      <strong>Red: {CARDANO_NETWORK}</strong>
      {!IS_PREPROD && " — la entrega de la demo es en PREPROD. Revisá CARDANO_NETWORK."}
      <span className="sim">Rampa fiat simulada y rotulada (sin conversión real).</span>
    </div>
  );
}

// ── Role switcher ──────────────────────────────────────────────────────────
function RoleSwitcher({
  role,
  onChange,
  connected,
}: {
  role: RoleId;
  onChange: (r: RoleId) => void;
  connected: ConnectedWallet | null;
}) {
  const current = ROLES[role];
  const matches = connected && connected.paymentKeyHash === current.paymentKeyHash;
  return (
    <section className="card">
      <h2>Rol de la demo</h2>
      <p className="muted">Elegí desde qué rol operás. La billetera conectada firma.</p>
      <div className="roles">
        {ROLE_ORDER.map((id) => (
          <button
            key={id}
            className={`chip ${id === role ? "chip-on" : ""}`}
            onClick={() => onChange(id)}
          >
            {ROLES[id].label}
          </button>
        ))}
      </div>
      <p className="muted small">{current.blurb}</p>
      {connected && (
        <p className={`match ${matches ? "ok" : "warn"}`}>
          {matches
            ? `La billetera conectada coincide con ${current.label}.`
            : `La billetera conectada NO coincide con ${current.label}. Para financiar, conectá la billetera del depositante (A).`}
        </p>
      )}
    </section>
  );
}

// ── Wallet connect ──────────────────────────────────────────────────────────
function WalletConnect({
  connected,
  onConnect,
  onDisconnect,
}: {
  connected: ConnectedWallet | null;
  onConnect: (w: ConnectedWallet) => void;
  onDisconnect: () => void;
}) {
  const [options, setOptions] = useState(availableWallets());
  const [error, setError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<string | null>(null);

  async function connect(name: string) {
    setError(null);
    setConnecting(name);
    try {
      const w = await connectWallet(name);
      onConnect(w);
      toast.ok(`Billetera conectada: ${name}`, w.networkId === 1 ? "Ojo: está en mainnet." : "Red de prueba (testnet/preprod).");
    } catch (e) {
      const msg = errorText(e);
      setError(msg);
      toast.err(`No se pudo conectar ${name}`, msg);
    } finally {
      setConnecting(null);
    }
  }

  if (connected) {
    const netName = connected.networkId === 1 ? "mainnet" : "testnet/preprod";
    return (
      <section className="card">
        <h2>Billetera</h2>
        <p>
          Conectada: <strong>{connected.name}</strong> ({netName})
        </p>
        <p className="muted small">
          {connected.changeAddress.slice(0, 24)}… · key {shortHex(connected.paymentKeyHash)}
        </p>
        <button className="btn-secondary" onClick={onDisconnect}>
          Desconectar
        </button>
      </section>
    );
  }

  return (
    <section className="card">
      <h2>Conectá tu billetera</h2>
      <p className="muted">Billeteras CIP-30 instaladas en este navegador:</p>
      {options.length === 0 && (
        <p className="warn">
          No se detectó ninguna billetera CIP-30. Instalá una (Eternl, Lace, …) en preprod y
          recargá. <button className="link" onClick={() => setOptions(availableWallets())}>Reintentar</button>
        </p>
      )}
      <div className="roles">
        {options.map((o) => (
          <button key={o.name} className="chip t-con" disabled={!!connecting} aria-busy={connecting === o.name} onClick={() => connect(o.name)}>
            {connecting === o.name ? <Spinner label="Conectando" /> : o.icon && <img src={o.icon} alt="" width={18} height={18} />}
            {connecting === o.name ? `Conectando ${o.name}…` : o.name}
          </button>
        ))}
      </div>
      {error && <p className="warn">{error}</p>}
    </section>
  );
}

// ── Create / accept / fund wizard (variant C: one action at a time) ─────────
type Draft = { principalAda: number; claimDeadlineDays: number };

function Wizard({
  connected,
  role,
  onFunded,
}: {
  connected: ConnectedWallet | null;
  role: RoleId;
  onFunded: (a: StoredAgreement) => void;
}) {
  const [draft, setDraft] = useState<Draft>({ principalAda: 100, claimDeadlineDays: 7 });
  const [terms, setTerms] = useState<AgreementTerms | null>(null);
  const [acceptedA, setAcceptedA] = useState(false);
  const [acceptedB, setAcceptedB] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // One prominent step at a time.
  const step = !connected ? 0 : !terms ? 1 : !(acceptedA && acceptedB) ? 2 : 3;

  async function defineAgreement() {
    setError(null);
    setBusy(true);
    try {
      setTerms(await buildTerms(draft));
      setInfo("Términos fijados. Ahora ambas partes los aceptan.");
      toast.ok("Términos fijados", "Se leyó la hora de la cadena correctamente.");
    } catch (e) {
      const msg = errorText(e);
      setError(msg);
      toast.err("No se pudieron fijar los términos", msg);
    } finally {
      setBusy(false);
    }
  }

  async function fund() {
    if (!connected || !terms) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const contract = makeContract(connected.api);
      const { built, agreement } = await contract.fund(terms);
      await built.sign();
      await built.submit();
      const stored: StoredAgreement = {
        createdAt: Date.now(),
        seedUtxo: agreement.seedUtxo,
        terms,
        fundTxHash: built.txHash,
        acceptedA,
        acceptedB,
      };
      upsertAgreement(stored);
      onFunded(stored);
      toast.ok("Depósito enviado a la red", `Tx ${shortHex(built.txHash, 8)}`);
    } catch (e) {
      const msg = errorText(e);
      setError(msg);
      toast.err("No se pudo financiar", msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <h2>Crear un acuerdo</h2>
      <ol className="stepper">
        <li className={step >= 0 ? "done" : ""}>Conectar billetera</li>
        <li className={step >= 1 ? "done" : ""}>Definir el acuerdo</li>
        <li className={step >= 2 ? "done" : ""}>Aceptar los términos</li>
        <li className={step >= 3 ? "done" : ""}>Financiar</li>
      </ol>

      {step === 0 && <p className="muted">Primero conectá una billetera (arriba) para continuar.</p>}

      {step >= 1 && (
        <div className="form">
          <label>
            Principal (ADA, mín. 5)
            <input
              type="number"
              min={5}
              value={draft.principalAda}
              disabled={!!terms}
              onChange={(e) => setDraft({ ...draft, principalAda: Number(e.target.value) })}
            />
          </label>
          <label>
            Plazo para reclamar (días)
            <input
              type="number"
              min={1}
              value={draft.claimDeadlineDays}
              disabled={!!terms}
              onChange={(e) =>
                setDraft({ ...draft, claimDeadlineDays: Number(e.target.value) })
              }
            />
          </label>
          <p className="muted small">
            Depositante: {ROLES.A.label} · Beneficiario: {ROLES.B.label} · Certificadores:
            O1/O2/O3 (umbral 2 de 3) · Árbitro: {ROLES.R.label}.
          </p>
          {!terms && (
            <button className="btn t-con" disabled={busy} aria-busy={busy} onClick={defineAgreement}>
              {busy ? <><Spinner /> Calculando…</> : "Fijar términos"}
            </button>
          )}
        </div>
      )}

      {terms && (
        <div className="terms">
          <p className="muted small">
            Compromiso de términos (terms_hash): <code>{shortHex(terms.termsHash, 10)}</code>
            <br />
            Vencimiento del reclamo: {fmtDate(terms.claimDeadline)}
          </p>
          {step === 2 && (
            <div className="accept">
              <label className="check">
                <input type="checkbox" checked={acceptedA} onChange={(e) => setAcceptedA(e.target.checked)} />
                {ROLES.A.label} acepta estos términos exactos
              </label>
              <label className="check">
                <input type="checkbox" checked={acceptedB} onChange={(e) => setAcceptedB(e.target.checked)} />
                {ROLES.B.label} acepta estos términos exactos
              </label>
              <p className="muted small">
                La aceptación se registra localmente para la demo; on-chain, A y B firman la
                financiación.
              </p>
            </div>
          )}
        </div>
      )}

      {step === 3 && (
        <div className="fund">
          <p>
            Todo listo. Vas a bloquear <strong>{ada(terms!.principalUnits)}</strong> en el
            contrato. La app no tiene ninguna clave para mover ese principal.
          </p>
          {role !== "A" && (
            <p className="warn small">
              Estás operando como {ROLES[role].label}, pero quien financia es el depositante (A).
            </p>
          )}
          <button className="btn t-con" disabled={busy} aria-busy={busy} onClick={fund}>
            {busy ? <><Spinner /> Firmando y enviando…</> : `Financiar ${ada(terms!.principalUnits)}`}
          </button>
        </div>
      )}

      {info && <p className="info">{info}</p>}
      {error && <p className="warn">{error}</p>}
    </section>
  );
}

// ── Agreement detail (variant C shell; verifiable timeline is V7) ───────────
function Detail({
  agreement,
  connected,
  onBack,
}: {
  agreement: StoredAgreement;
  connected: ConnectedWallet | null;
  onBack: () => void;
}) {
  const [onchain, setOnchain] = useState<DecodedDatum | null>(null);
  const [status, setStatus] = useState<string>("Sin consultar la cadena todavía.");
  const [busy, setBusy] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const { terms } = agreement;

  // Deriving the script address needs the bundled blueprint; if it is missing,
  // makeContract throws. Compute it defensively so expanding the details can
  // never white-screen the app — show a clear note instead.
  const scriptAddr = useMemo(() => {
    try {
      return reconstructAgreement(
        makeContract(connected?.api),
        agreement.seedUtxo,
        terms,
      ).scriptAddress;
    } catch {
      return null;
    }
  }, [connected, agreement.seedUtxo, terms]);

  async function refresh() {
    setBusy(true);
    setStatus("Consultando la cadena…");
    try {
      const contract = makeContract(connected?.api);
      const handle = reconstructAgreement(contract, agreement.seedUtxo, terms);
      const state = await readAgreementState(contract, handle);
      if (!state) {
        setOnchain(null);
        setStatus("No se encontró el UTxO de estado (¿aún no financiado o ya cerrado?).");
        toast.info("Consulta hecha, sin estado", "No hay UTxO de estado: ¿aún no financiado o ya cerrado?");
      } else {
        setOnchain(state.decoded);
        setStatus("Estado leído de la cadena.");
        toast.ok("Estado leído de la cadena", STATE_LABEL[state.decoded.state].title);
      }
    } catch (e) {
      const msg = errorText(e);
      setStatus(msg);
      toast.err("No se pudo consultar la cadena", msg);
    } finally {
      setBusy(false);
    }
  }

  const stateLabel = onchain ? STATE_LABEL[onchain.state] : null;

  return (
    <section className="card">
      <button className="link" onClick={onBack}>
        ← Volver
      </button>
      <h2>Detalle del acuerdo</h2>

      <div className="state">
        {stateLabel ? (
          <>
            <span className={`state-badge state-${onchain!.state}`}>{stateLabel.title}</span>
            <span className="muted small">{stateLabel.note}</span>
          </>
        ) : (
          <span className="muted">{status}</span>
        )}
      </div>

      <dl className="grid">
        <dt>Principal</dt>
        <dd>{ada(terms.principalUnits)}</dd>
        <dt>Depositante (A)</dt>
        <dd>
          {ROLES.A.label}
          <br />
          <span className="muted small">{terms.refundAddress.slice(0, 28)}…</span>
        </dd>
        <dt>Beneficiario (B)</dt>
        <dd>
          {ROLES.B.label}
          <br />
          <span className="muted small">{terms.payoutAddress.slice(0, 28)}…</span>
        </dd>
        <dt>Certificadores</dt>
        <dd>O1 / O2 / O3 — umbral 2 de 3</dd>
        <dt>Árbitro</dt>
        <dd>{ROLES.R.label}</dd>
        <dt>Vence el reclamo</dt>
        <dd>{fmtDate(terms.claimDeadline)}</dd>
        <dt>Devolución (due_at)</dt>
        <dd>{fmtDate(terms.dueAt)}</dd>
        {agreement.fundTxHash && (
          <>
            <dt>Tx de financiación</dt>
            <dd>
              <code>{shortHex(agreement.fundTxHash, 10)}</code>
            </dd>
          </>
        )}
      </dl>

      <button className="btn-secondary t-con" disabled={busy} aria-busy={busy} onClick={refresh}>
        {busy ? <><Spinner /> Consultando…</> : "Actualizar estado on-chain"}
      </button>

      <button className="link block" onClick={() => setShowMore((s) => !s)}>
        {showMore ? "Ocultar detalles" : "Ver detalles"}
      </button>
      {showMore && (
        <div className="more">
          <p className="muted small">
            agreement_id: <code>{shortHex(terms.agreementId, 10)}</code>
            <br />
            terms_hash: <code>{shortHex(terms.termsHash, 10)}</code>
            <br />
            script address:{" "}
            <code>
              {scriptAddr ? `${scriptAddr.slice(0, 32)}…` : "no disponible (falta blueprint)"}
            </code>
          </p>
          <p className="muted small">
            La cronología verificable (hashes de cada transición) se agrega en V7.
          </p>
        </div>
      )}
    </section>
  );
}

// ── App shell ────────────────────────────────────────────────────────────
export default function App() {
  const [role, setRole] = useState<RoleId>("A");
  const [connected, setConnected] = useState<ConnectedWallet | null>(null);
  const [agreements, setAgreements] = useState<StoredAgreement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"demo" | "chain">("demo");
  // La landing abre la app en una pantalla concreta con #id (por ejemplo #inmo).
  const [screen, setScreenState] = useState<ScreenId>(() => {
    const h = window.location.hash.slice(1);
    return (SCREENS.some((x) => x.id === h) ? h : "entrar") as ScreenId;
  });
  const setScreen = (id: ScreenId) => {
    setScreenState(id);
    window.history.replaceState(null, "", `#${id}`);
  };
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.slice(1);
      if (SCREENS.some((x) => x.id === h)) setScreenState(h as ScreenId);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const canSignReal = SHOW_CHAIN && BLUEPRINT_OK && HAS_PROVIDER_KEY && !!connected;

  useEffect(() => setAgreements(loadAgreements()), []);
  const settings = useMemo(() => settingsStatus(), []);

  const current = agreements.find((a) => a.terms.agreementId === selected) ?? null;

  function handleFunded(a: StoredAgreement) {
    setAgreements(loadAgreements());
    setSelected(a.terms.agreementId);
  }

  function doExport() {
    const blob = new Blob([exportAgreements()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "garantia-agreements.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function doImport(file: File) {
    file.text().then((t) => {
      try {
        setAgreements(importAgreements(t));
      } catch {
        /* ignore malformed import */
      }
    });
  }

  // Con CADENA=1, el selector Demo / En la cadena vive en la barra de la app.
  const modo = SHOW_CHAIN ? (
    <nav className="d-seg d-modo" aria-label="Modo">
      <button className={tab === "demo" ? "on" : ""} aria-pressed={tab === "demo"} onClick={() => setTab("demo")}>Demo</button>
      <button className={tab === "chain" ? "on" : ""} aria-pressed={tab === "chain"} onClick={() => setTab("chain")}>En la cadena</button>
    </nav>
  ) : null;

  return (
    <div className={tab === "demo" ? "d-app" : "d-app c-app"}>
      {tab === "demo" ? (
        <GuidedDemo
          screen={screen}
          setScreen={setScreen}
          connected={connected}
          onConnect={setConnected}
          goChain={() => setTab("chain")}
          canSignReal={canSignReal}
          barraExtra={modo}
        />
      ) : (
      <div className="d-frame">
        <div className="d-barra">
          <a className="d-home" href="/" title="Inicio"><b><BrandKey size={20} /> Garantía <small>en Cardano</small></b></a>
          {modo}
          <span className="d-r">Red de prueba · {CARDANO_NETWORK}</span>
        </div>
        <div className="d-scroll"><div className="d-scroll-in"><div className="d-pad c-col">
        <h1 className="d-h">En la cadena</h1>
        <p className="d-s">Acá la billetera y el depósito son reales, en la red de prueba de Cardano.</p>

      <NetworkBanner />

      {!BLUEPRINT_OK && (
        <div className="banner banner-warn">
          No hay blueprint empaquetado. Ejecutá <code>just build</code> antes de levantar el
          frontend.
        </div>
      )}
      {!HAS_PROVIDER_KEY && (
        <div className="banner banner-warn">
          Falta la clave del proveedor <strong>{PROVIDER_LABEL}</strong>. Copiá{" "}
          <code>.env.example</code> a <code>.env.local</code> en la raíz del repo y completá la
          clave (por defecto <code>DEMETER_API_KEY</code>). Sin ella no se puede consultar la
          cadena ni financiar.
        </div>
      )}
      {!settings.deployed && (
        <div className="banner banner-info">
          Settings (pausa del protocolo) no desplegado: financiar funciona; vencer/expirar queda
          para cuando exista <code>off-chain/settings.json</code> (V7/V8).
        </div>
      )}

      <WalletConnect connected={connected} onConnect={setConnected} onDisconnect={() => setConnected(null)} />
      <RoleSwitcher role={role} onChange={setRole} connected={connected} />

      {current ? (
        <Detail agreement={current} connected={connected} onBack={() => setSelected(null)} />
      ) : (
        <>
          <Wizard connected={connected} role={role} onFunded={handleFunded} />

          <section className="card">
            <h2>Acuerdos ({agreements.length})</h2>
            {agreements.length === 0 && <p className="muted">Todavía no creaste ninguno.</p>}
            <ul className="list">
              {agreements.map((a) => (
                <li key={a.terms.agreementId}>
                  <button className="link" onClick={() => setSelected(a.terms.agreementId)}>
                    {ada(a.terms.principalUnits)} · {shortHex(a.terms.agreementId, 6)}
                  </button>
                  <span className="muted small"> · {fmtDate(a.createdAt)}</span>
                </li>
              ))}
            </ul>
            <div className="io">
              <button className="btn-secondary" onClick={doExport} disabled={agreements.length === 0}>
                Exportar
              </button>
              <label className="btn-secondary file">
                Importar
                <input
                  type="file"
                  accept="application/json"
                  onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])}
                />
              </label>
            </div>
          </section>
        </>
      )}

        </div></div></div>
      </div>
      )}

      <footer className="muted small d-foot">
        Red de prueba Cardano (preprod) · la app no custodia ni puede mover el depósito · pagos en pesos, identidad y verificación de impagos con datos de ejemplo · Cardano™ es marca de Cardano Foundation; proyecto independiente.
      </footer>
      <Toaster />
    </div>
  );
}
