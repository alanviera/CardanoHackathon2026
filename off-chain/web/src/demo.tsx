import { createPortal } from "react-dom";
// Guided demo screens (pitch flow). Everything here runs with sample data in
// the browser; the real on-chain flows (wallet, fund, read state) live in the
// "En la cadena" tab of App.tsx and are untouched.
import { Component, createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import type { ConnectedWallet } from "./wallet.js";
import { getLang, iniciarIdioma, setLang, type Lang } from "./i18n.js";
import { Spinner, toast } from "./toast.js";

// ── Numbers of the example (Alan's spec 3) ───────────────────────────────────
export const RENT = 750;
const COST_RATE = 0.1;
const MONTHS = ["Dic", "Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov"];
const MONTHS_LONG = [
  "diciembre", "enero", "febrero", "marzo", "abril", "mayo",
  "junio", "julio", "agosto", "septiembre", "octubre", "noviembre",
];

const nf = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat("es-AR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const usd = (n: number) => nf.format(Math.round(n));

const PHOTO = {
  lucia: "https://images.unsplash.com/photo-1758273705867-c7d3d0eac839?w=400&q=70&fit=crop",
  jorge: "https://images.unsplash.com/photo-1720805752653-10ddccea4c94?w=400&q=70&fit=crop",
  inmo: "https://images.unsplash.com/photo-1770199105692-9e52ff137cad?w=400&q=70&fit=crop",
};

type MonthState = "ent" | "cad" | "pen" | "imp" | "fut";
const MONTH_LABEL: Record<MonthState, string> = {
  ent: "Pagado",
  cad: "Confirmado en Cardano",
  pen: "Pendiente",
  imp: "Impago acreditado",
  fut: "",
};

type Role = "" | "inquilino" | "propietario" | "inmobiliaria";
type Wallet = "" | "Eternl" | "Lace";
type Demo = {
  role: Role;
  name: string;
  wallet: Wallet;
  months: MonthState[];
  accepted: boolean;
  funded: boolean;
  closed: "" | "owner" | "tenant";
  plazo: number; // duración del contrato en meses
  checks: boolean[]; // tildes de «confirmá que entendés» (se mantienen al ir y volver)
  ownerOk: boolean; // el dueño aceptó la propuesta (sin eso, quien alquila no puede depositar)
  pagaCon: PagaCon; // con qué paga quien alquila; la conversión se hace sola
  cobraEn: CobraEn; // en qué recibe el dueño
  cuenta: { ars: Cuenta | null; usd: Cuenta | null; cripto: string }; // a dónde le llega (datos de ejemplo)
  conectado: Partial<Record<PagaCon, string>>; // medios de pago conectados por quien alquila (simulado)
};
type Cuenta = { clave: string; titular: string };
// CBU/CVU: 22 dígitos. Alias: 6 a 20 caracteres, letras, números, puntos o guiones.
const claveOk = (v: string) => /^\d{22}$/.test(v) || /^[a-zA-Z0-9.-]{6,20}$/.test(v);
const enmascarar = (v: string) => (/^\d{22}$/.test(v) ? `${v.slice(0, 3)}…${v.slice(-4)}` : v);
type PagaCon = "ars" | "usd" | "tarjeta" | "cripto";
type CobraEn = "ars" | "usd" | "cripto";
const COTIZ = 1450; // pesos por dólar, de ejemplo
const PAGA: Record<PagaCon, { l: string; medio: string; monto: (usd: number) => string }> = {
  ars: { l: "Pesos", medio: "Transferencia en pesos", monto: (u) => `ARS ${usd(u * COTIZ)}` },
  usd: { l: "Dólares", medio: "Transferencia en dólares", monto: (u) => `USD ${usd(u)}` },
  tarjeta: { l: "Tarjeta", medio: "Tarjeta de débito", monto: (u) => `ARS ${usd(u * COTIZ)}` },
  cripto: { l: "Billetera", medio: "Billetera de Cardano", monto: (u) => `${usd(u)} tUSD` },
};
const COBRA: Record<CobraEn, { l: string; largo: string; monto: (usd: number) => string }> = {
  ars: { l: "Pesos", largo: "pesos en su cuenta", monto: (u) => `ARS ${usd(u * COTIZ)}` },
  usd: { l: "Dólares", largo: "dólares en su cuenta", monto: (u) => `USD ${usd(u)}` },
  cripto: { l: "Billetera", largo: "su billetera de Cardano", monto: (u) => `${usd(u)} tUSD` },
};
// Fin del contrato: empieza el 01/12/2026 y termina el último día del mes N.
const finDe = (plazo: number) => {
  const d = new Date(2026, 11 + plazo, 0);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

const START: Demo = {
  role: "",
  name: "",
  wallet: "",
  months: ["ent", "ent", "ent", "ent", "cad", "pen", "fut", "fut", "fut", "fut", "fut", "fut"],
  accepted: false,
  funded: false,
  closed: "",
  plazo: 12,
  checks: [],
  ownerOk: false,
  pagaCon: "ars",
  cobraEn: "ars",
  cuenta: { ars: { clave: "maqueta.cobro.pesos", titular: "Jorge (ejemplo)" }, usd: null, cripto: "addr_test1qz…9k2f" },
  conectado: {},
};
const KEY = "garantia.demo.v1";
function loadDemo(): Demo {
  try {
    const raw = localStorage.getItem(KEY);
    const d = raw ? { ...START, ...(JSON.parse(raw) as Partial<Demo>) } : START;
    if (!Array.isArray(d.months) || d.months.length !== 12) d.months = START.months;
    if (typeof d.name !== "string") d.name = "";
    if (typeof d.plazo !== "number" || d.plazo < 1) d.plazo = START.plazo;
    if (d.wallet !== "Eternl" && d.wallet !== "Lace") d.wallet = "";
    if (!Array.isArray(d.checks)) d.checks = [];
    if (typeof d.ownerOk !== "boolean") d.ownerOk = false;
    if (!["ars", "usd", "tarjeta", "cripto"].includes(d.pagaCon)) d.pagaCon = "ars";
    if (!["ars", "usd", "cripto"].includes(d.cobraEn)) d.cobraEn = "ars";
    if (!d.cuenta || typeof d.cuenta !== "object" || typeof d.cuenta.cripto !== "string") d.cuenta = START.cuenta;
    if (!d.conectado || typeof d.conectado !== "object") d.conectado = {};
    d.closed = "";
    return d;
  } catch {
    return START;
  }
}

// Personas de la demo: quien entra reemplaza a la persona de ejemplo de su rol.
const EXAMPLE = { inquilino: "Lucía", propietario: "Jorge", inmobiliaria: "Inmobiliaria Sur" } as const;
type People = { tenant: string; owner: string; agency: string };
function peopleOf(d: Demo): People {
  const n = (d.name ?? "").trim();
  return {
    tenant: d.role === "inquilino" && n ? n : EXAMPLE.inquilino,
    owner: d.role === "propietario" && n ? n : EXAMPLE.propietario,
    agency: d.role === "inmobiliaria" && n ? n : EXAMPLE.inmobiliaria,
  };
}
const PeopleCtx = createContext<People>(peopleOf(START));
const BackCtx = createContext<(() => void) | null>(null);
const usePeople = () => useContext(PeopleCtx);

export const SCREENS = [
  { id: "entrar", n: 1, title: "Entrar", who: "Bienvenida" },
  { id: "simular", n: 2, title: "Simulador", who: "Lucía" },
  { id: "aceptar", n: 3, title: "Aceptación", who: "Jorge" },
  { id: "financiar", n: 4, title: "Financiar", who: "Lucía" },
  { id: "tablero", n: 5, title: "Tablero", who: "Lucía" },
  { id: "pagos", n: 6, title: "Pagos", who: "Lucía" },
  { id: "impago", n: 7, title: "Impago", who: "Cómo funciona" },
  { id: "liquidar", n: 8, title: "Liquidación", who: "Jorge" },
  { id: "vuelve", n: 9, title: "Vuelve el 90 %", who: "Lucía" },
  { id: "inmo", n: 10, title: "Inmobiliaria", who: "Inmobiliaria Sur" },
  { id: "situacion", n: 11, title: "Estado de situación", who: "Inmobiliaria Sur" },
  { id: "cartera", n: 12, title: "Reglas por contrato", who: "Inmobiliaria Sur" },
  { id: "admin", n: 13, title: "Vista general", who: "Administración" },
  { id: "admin-inmos", n: 14, title: "Inmobiliarias", who: "Administración" },
  { id: "admin-reclamos", n: 15, title: "Reclamos", who: "Administración" },
  { id: "medio", n: 16, title: "Pago del alquiler", who: "Lucía" },
] as const;
export type ScreenId = (typeof SCREENS)[number]["id"];

// ── Small pieces ─────────────────────────────────────────────────────────────
function Key({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
        <path d="M17.5 16A6.5 6.5 0 1 1 15.2 11" />
        <polyline points="14.3,7.1 15.2,11 11.2,10.8" />
        <path d="M17.5 16H29M25 16v4M28.5 16v3" />
      </g>
    </svg>
  );
}
export { Key as BrandKey };

function useCountUp(target: number, run: unknown) {
  const [v, setV] = useState(target);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setV(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 1200);
      setV(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, run]);
  return v;
}

function Confetti({ run }: { run: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, k) => ({
        left: Math.random() * 100,
        dx: Math.random() * 120 - 60,
        r: Math.random() * 720,
        dur: 1.6 + Math.random() * 1.4,
        delay: Math.random() * 0.4,
        c: ["#B4472A", "#F4D9B8", "#A86A00", "#111412", "#F7E3D9"][k % 5],
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [run],
  );
  if (!run) return null;
  return (
    <div className="d-confeti" aria-hidden="true" key={run}>
      {pieces.map((p, k) => (
        <i
          key={k}
          style={{
            left: `${p.left}%`,
            background: p.c,
            animationDuration: `${p.dur}s`,
            animationDelay: `${p.delay}s`,
            ["--dx" as string]: `${p.dx}px`,
            ["--r" as string]: `${p.r}deg`,
          }}
        />
      ))}
    </div>
  );
}

function Row({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) {
  return (
    <div className={`d-row ${strong ? "d-row-strong" : ""}`}>
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );
}

// ── 1B · Entrar: tres cartas, ¿quién sos en este alquiler? ──────────────────
const ROLES = [
  {
    id: "inquilino",
    label: "Inquilino/a",
    photo: "https://images.unsplash.com/photo-1758273705867-c7d3d0eac839?w=420&h=540&q=70&fit=crop",
    back: "Depositás una vez, pagás el alquiler y al terminar el contrato te vuelve el 90 %.",
  },
  {
    id: "propietario",
    label: "Propietario/a",
    photo: "https://images.unsplash.com/photo-1720805752653-10ddccea4c94?w=420&h=540&q=70&fit=crop",
    back: "Ves cada pago. Si faltan dos meses seguidos, la garantía se libera a tu favor.",
  },
  {
    id: "inmobiliaria",
    label: "Inmobiliaria",
    photo: "https://images.unsplash.com/photo-1770199105692-9e52ff137cad?w=420&h=540&q=70&fit=crop",
    back: "Armás la propuesta y seguís tus contratos. Nunca tocás la plata.",
  },
] as const;

const NAME_HINTS: Record<Exclude<Role, "">, { label: string; ac: string; ph: string; list: string[] }> = {
  inquilino: { label: "Tu nombre", ac: "name", ph: "Ej.: Lucía Fernández", list: ["Lucía Fernández", "Martín Gómez", "Sofía Ramírez"] },
  propietario: { label: "Tu nombre", ac: "name", ph: "Ej.: Jorge Medina", list: ["Jorge Medina", "Ana López", "Carlos Pereyra"] },
  inmobiliaria: { label: "Nombre de la inmobiliaria", ac: "organization", ph: "Ej.: Inmobiliaria Sur", list: ["Inmobiliaria Sur", "Propiedades Centro", "Estudio Norte"] },
};

function Entrar({ demo, set, next }: { demo: Demo; set: (d: Partial<Demo>) => void; next: () => void }) {
  const [role, setRole] = useState<Role>(demo.role);
  const [name, setName] = useState(demo.name);
  const ok = !!role && name.trim().length > 1;
  const [tried, setTried] = useState(false);
  const go = (wallet: Wallet) => {
    if (!ok) { setTried(true); return; }
    set({ role, name: name.trim(), wallet });
    next();
  };
  const error = !tried ? "" : !role ? "Elegí si sos inquilino/a, propietario/a o inmobiliaria." : name.trim().length < 2 ? "Escribí tu nombre para seguir." : "";
  const hint = role ? NAME_HINTS[role] : null;
  return (
    <div className="d-pad d-ancho">
      <h1 className="d-h">¿Quién sos en este alquiler?</h1>
      <p className="d-s">Tocá una carta para ver qué podés hacer.</p>
      <div className="d-cartas">
        {ROLES.map((r, i) => (
          <button
            key={r.id}
            type="button"
            className={`d-carta d-sube ${role === r.id ? "on" : ""}`}
            style={{ animationDelay: `${i * 0.1}s` }}
            aria-pressed={role === r.id}
            onClick={() => {
              if (role !== r.id) setName(demo.role === r.id ? demo.name : EXAMPLE[r.id]);
              setRole(r.id);
            }}
          >
            <span className="d-cara" style={{ backgroundImage: `url(${r.photo})` }} />
            <span className="d-dorso"><b>{r.label}</b>{r.back}</span>
            <span className="d-carta-nom"><i aria-hidden="true" />{r.label}</span>
          </button>
        ))}
      </div>
      <div className={`d-entrar ${role ? "on" : ""}`}>
        {hint ? (
          <div className="d-nombre">
            <label className="d-n" htmlFor="d-nom">{hint.label}</label>
            <input
              id="d-nom"
              name={hint.ac}
              autoComplete={hint.ac}
              list="d-nom-sug"
              placeholder={hint.ph}
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={!!error && !!role}
              aria-describedby={error ? "d-entrar-error" : undefined}
              onFocus={(e) => e.target.select()}
            />
            <datalist id="d-nom-sug">
              {hint.list.map((x) => <option key={x} value={x} />)}
            </datalist>
          </div>
        ) : null}
        {error && <p className="d-error" id="d-entrar-error" role="alert">{error}</p>}
        <Seguir onClick={() => go("")} note="La billetera la conectás recién cuando haya que firmar." />
      </div>
    </div>
  );
}

// ── Botón genérico para avanzar en los pasos del inicio ─────────────────────
function Seguir({ onClick, disabled, note, children = "Seguir" }: { onClick: () => void; disabled?: boolean; note?: string; children?: ReactNode }) {
  const back = useContext(BackCtx);
  return (
    <div className="d-seguir">
      <div className="d-seguir-btns">
        {back && <button className="d-btn d-bb" onClick={back}>Anterior</button>}
        <button className="d-btn d-bt" disabled={disabled} onClick={onClick}>{children}</button>
      </div>
      {note && <p className="d-n">{note}</p>}
    </div>
  );
}

// ── 2A · Simulador ──────────────────────────────────────────────────────────
function Simular({ demo, set, next }: { demo: Demo; set: (d: Partial<Demo>) => void; next: () => void }) {
  const [txt, setTxt] = useState(String(RENT));
  const plazo = demo.plazo;
  const otro = ![12, 24, 36].includes(plazo);
  const [otroTxt, setOtroTxt] = useState(otro ? String(plazo) : "48");
  const rent = Math.max(0, Number(txt.replace(/\D/g, "")) || 0);
  const g = rent * 3;
  const c = g * COST_RATE;
  const b = g - c;
  return (
    <div className="d-pad d-ancho">
      <h1 className="d-h">Detalles del contrato</h1>
      <div className="d-sim2">
        <div className="d-sim-in">
          <label className="d-n" htmlFor="d-alq">Valor del alquiler por mes</label>
          <div className="d-monto">
            <span>USD</span>
            <input
              id="d-alq"
              inputMode="numeric"
              value={txt}
              onChange={(e) => setTxt(e.target.value.replace(/\D/g, "").slice(0, 6))}
              onBlur={() => setTxt(String(rent || RENT))}
            />
          </div>
          <input
            className="d-range"
            type="range"
            min={200}
            max={3000}
            step={50}
            value={Math.min(3000, Math.max(200, rent))}
            onChange={(e) => setTxt(e.target.value)}
            aria-label="Alquiler mensual en USD"
          />
          <p className="d-n">Escribí el monto o mové la barra. La garantía de ejemplo es de 3 meses de alquiler.</p>
          <span className="d-n d-mt">Duración</span>
          <div className="d-seg d-seg-plazo" aria-label="Duración del contrato">
            {[12, 24, 36].map((m) => (
              <button key={m} className={plazo === m ? "on" : ""} onClick={() => set({ plazo: m })}>{m} meses</button>
            ))}
            <button className={otro ? "on" : ""} onClick={() => set({ plazo: Number(otroTxt) || 48 })}>Otro</button>
            {otro && (
              <span className="d-plazo-otro">
                <input
                  inputMode="numeric"
                  aria-label="Meses de contrato"
                  value={otroTxt}
                  maxLength={2}
                  title="Entre 3 y 99 meses"
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 2);
                    setOtroTxt(v);
                    const n = Number(v);
                    if (n >= 3 && n <= 99) set({ plazo: n });
                  }}
                  onBlur={() => {
                    const n = Math.min(99, Math.max(3, Number(otroTxt) || plazo));
                    setOtroTxt(String(n));
                    set({ plazo: n });
                  }}
                />
                meses
              </span>
            )}
          </div>
          <span className="d-n d-mt">Forma de pago de la mensualidad</span>
          <div className="d-seg" aria-label="Forma de pago de la mensualidad">
            {(Object.keys(PAGA) as PagaCon[]).map((x) => (
              <button key={x} className={demo.pagaCon === x ? "on" : ""} aria-pressed={demo.pagaCon === x} onClick={() => set({ pagaCon: x })}>{PAGA[x].l}</button>
            ))}
          </div>
          <p className="d-n">La podés cambiar después.</p>
        </div>
        <div className="d-sim-res">
          <Row k="Contrato" v={`${plazo} meses · hasta ${finDe(plazo)}`} />
          <Row k="Ponés (3 meses)" v={`USD ${usd(g)}`} />
          <Row k="Costos, 10 % (hipótesis)" v={`− ${usd(c)}`} />
          <Row k="Guardado, te vuelve al final" v={usd(b)} strong />
          <p className="d-n">
            Cubre <b>{nf1.format(rent ? b / rent : 0)}</b> meses de alquiler. Sin rendimientos. Los costos se descuentan, no se suman.
          </p>
          <span className="d-tip">
            <button type="button" className="d-tip-btn" aria-describedby="d-tip-plata">¿Qué pasa con la plata? <i aria-hidden="true">i</i></button>
            <span className="d-tip-pop" role="tooltip" id="d-tip-plata">
              <ol className="d-recorrido">
              <li><b>Hoy</b><span>Depositás USD {usd(g)} una sola vez, en vez de pagar un seguro.</span></li>
              <li><b>Durante los {plazo} meses</b><span>Quedan guardados {usd(b)} en Cardano. Nadie los puede mover por fuera de las reglas.</span></li>
              <li><b>Al terminar</b><span>Si se cumplió, te vuelven los {usd(b)}. Si faltaron dos meses seguidos, los cobra el dueño.</span></li>
            </ol>
            </span>
          </span>
        </div>
      </div>
      <Seguir disabled={!rent} onClick={next} />
    </div>
  );
}

// ── Firma simulada con la billetera conectada (Eternl o Lace) ──────────────
function Firma({ demo, set, label, amount, concept, done, onSigned, disabled }: {
  demo: Demo; set: (d: Partial<Demo>) => void; label: string; amount: string; concept: string; done: string; onSigned: () => void; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="d-firma">
      <button className="d-btn d-bt d-wide" disabled={disabled} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && (
        <WalletModal demo={demo} set={set} amount={amount} concept={concept} done={done} signLabel={label} onDone={onSigned} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}

// ── 3B · Aceptación (cambia según quién entró) ────────────────────────────
function acceptCopy(role: Role, p: People) {
  if (role === "inquilino")
    return {
      photo: PHOTO.lucia,
      title: "Antes de aceptar, confirmá que entendés",
      sub: "Propuesta GAR-0412 · Depto 4.º B",
      estado: { ok: true, t: "El dueño ya aceptó" },
      rules: [
        "Pongo 3 meses de alquiler: el 10 % son costos y el resto queda guardado.",
        "El dueño cobra el saldo solo si faltan 2 meses seguidos, acreditados.",
        "Un solo mes sin pagar no alcanza para que cobre.",
        "Si cumplo el contrato, el saldo vuelve a mí al terminar.",
      ],
      cta: "Aceptar la propuesta",
    };
  if (role === "inmobiliaria")
    return {
      photo: PHOTO.inmo,
      title: "Antes de enviar la propuesta, confirmá que la entendés",
      sub: "Propuesta GAR-0412 · Depto 4.º B",
      estado: { ok: false, t: "Falta que acepten quien alquila y el dueño" },
      rules: [
        "La cobertura es de hasta USD 2.025 (2,7 meses). No hay respaldo extra.",
        `${p.owner} cobra el saldo solo con 2 meses seguidos impagos y acreditados.`,
        `Si ${p.tenant} cumple, el saldo vuelve a ${p.tenant}.`,
        "Como inmobiliaria, nunca tocamos ni movemos la plata.",
      ],
      cta: "Enviar la propuesta a las dos partes",
    };
  return {
    photo: PHOTO.jorge,
    title: "Antes de aceptar, confirmá que entendés",
    sub: "Propuesta GAR-0412 · Depto 4.º B",
    estado: { ok: true, t: "Quien alquila ya aceptó" },
    rules: [
      "La cobertura es de hasta USD 2.025 (2,7 meses). No hay respaldo extra.",
      "Cobro el saldo solo con 2 meses seguidos impagos y acreditados.",
      "Se cobra una sola vez y entero. No hay pagos parciales.",
      `Si ${p.tenant} cumple, el saldo vuelve a ${p.tenant}.`,
    ],
    cta: "Aceptar la propuesta",
  };
}
function Llave({ name, on, note }: { name: string; on: boolean; note: string }) {
  return (
    <div className={`d-llave ${on ? "on" : ""}`}>
      <Key size={46} />
      <b>{name}</b>
      <span>{note}</span>
    </div>
  );
}
function Aceptar({ demo, set, next }: { demo: Demo; set: (d: Partial<Demo>) => void; next: () => void }) {
  const people = usePeople();
  const c = acceptCopy(demo.role, people);
  const checked = c.rules.map((_, k) => demo.accepted || !!demo.checks[k]);
  const setChecked = (v: boolean[]) => set({ checks: v });
  const [signed, setSigned] = useState(demo.accepted);
  const n = checked.filter(Boolean).length;
  const all = n === c.rules.length;
  const me: "tenant" | "owner" | "agency" = demo.role === "inquilino" ? "tenant" : demo.role === "inmobiliaria" ? "agency" : "owner";
  const tenantOn = me === "owner" || (me === "tenant" && signed);
  const ownerOn = (me === "tenant" && (demo.ownerOk || signed)) || (me === "owner" && signed);
  const esperando = me === "tenant" && !ownerOn;
  const estado = me === "tenant" ? (ownerOn ? { ok: true, t: "El dueño ya aceptó" } : { ok: false, t: "Esperando que acepte el dueño" }) : c.estado;
  const onSigned = useMemo(() => () => {
    setSigned(true);
    set({ accepted: true });
  }, [set]);
  return (
    <div className="d-pad">
      <div className="d-flex d-gap">
        <img className="d-av" src={c.photo} alt="" />
        <div>
          <h1 className="d-h d-h-sm">{c.title}</h1>
          <p className="d-n">
            {c.sub} ·{" "}
            <span className={`d-acepto ${estado.ok ? "ok" : ""}`}>
              <i aria-hidden="true">{estado.ok ? "✓" : ""}</i>
              {estado.t}
            </span>
          </p>
        </div>
      </div>
      <div className="d-bar"><i style={{ width: `${(n / c.rules.length) * 100}%` }} /></div>
      {c.rules.map((r, k) => (
        <label key={k} className={`d-chk ${checked[k] ? "on" : ""}`}>
          <input
            type="checkbox"
            checked={checked[k]}
            onChange={(e) => setChecked(checked.map((x, j) => (j === k ? e.target.checked : x)))}
          />
          {r}
        </label>
      ))}
      {all && (
        <div className="d-sube">
          <p className="d-s d-mt">
            {me === "agency"
              ? "La garantía se activa cuando firman las dos partes. La inmobiliaria no firma: nunca toca la plata."
              : signed
                ? "Firmaron las dos partes: la propuesta queda lista."
                : esperando
                  ? "Para depositar hace falta que el dueño acepte primero."
                  : `Falta tu firma, ${me === "tenant" ? people.tenant : people.owner}.`}
          </p>
          <div className="d-llaves">
            <Llave name={people.tenant} on={tenantOn} note={tenantOn ? (me === "tenant" ? "firmaste recién" : "aceptó el 28/11") : me === "tenant" ? "falta tu firma" : "falta su firma"} />
            <Llave name={people.owner} on={ownerOn} note={ownerOn ? (me === "owner" ? "firmaste recién" : "aceptó recién") : me === "owner" ? "falta tu firma" : "esperando que acepte"} />
          </div>
          {esperando && (
            <p className="d-n d-sim-dueno">
              Maqueta: <button className="d-link" onClick={() => set({ ownerOk: true })}>simular que el dueño acepta</button>
            </p>
          )}
          {me === "agency" ? (
            <Seguir onClick={() => { set({ accepted: true }); next(); }}>{c.cta}</Seguir>
          ) : signed ? (
            <Seguir onClick={next} />
          ) : (
            <Firma
              disabled={esperando}
              demo={demo}
              set={set}
              label={me === "tenant" ? "Firmar y depositar" : "Firmar y aceptar"}
              amount={me === "tenant" ? "2.250 tUSD" : "Sin movimiento de fondos"}
              concept={me === "tenant" ? "Aceptar la propuesta y depositar la garantía GAR-0412" : "Aceptar la propuesta GAR-0412"}
              done={me === "tenant" ? "Firmado y depositado" : "Propuesta firmada"}
              onSigned={onSigned}
            />
          )}
        </div>
      )}
    </div>
  );
}

// ── 4C · Financiar ──────────────────────────────────────────────────────────
function Financiar({
  demo,
  set,
  next,
  goChain,
  canSignReal,
}: {
  demo: Demo;
  set: (d: Partial<Demo>) => void;
  next: () => void;
  goChain: () => void;
  canSignReal: boolean;
}) {
  const people = usePeople();
  // La firma (aceptar y depositar) ya se hizo en el paso 3: esto es solo el resumen.
  useEffect(() => {
    if (!demo.funded) set({ funded: true });
  }, [demo.funded, set]);
  return (
    <div className="d-pad">
      <div className="d-ticket-wrap">
        <h1 className="d-h d-h-sm">Resumen de tu garantía</h1>
        <p className="d-s">Firmaste y depositaste en el paso anterior. Esto es lo que quedó registrado.</p>
        <div className="d-ticket d-sube">
          <div className="d-flex d-between">
            <b className="d-ticket-marca"><Key size={20} /> Garantía GAR-0412</b>
            <span className="d-n">01/12/2026</span>
          </div>
          <div className="d-ticket-monto"><small>USD</small>2.025</div>
          <p className="d-n">guardados para {demo.role === "inquilino" ? "vos" : people.tenant} · Depto 4.º B</p>
          <Row k="Pusiste" v="2.250" />
          <Row k="Costos (10 %)" v="225" />
          <Row k="Cubre" v="2,7 meses de alquiler" />
          <Row k="Contrato" v={`${demo.plazo} meses · hasta ${finDe(demo.plazo)}`} />
          <Row k="Firmaron" v={`${people.tenant} y ${people.owner}`} />
          <div className="d-ticket-pie">
            <code>tx 9f3a…c21e</code>
            <span className="d-tag d-tag-ok">Confirmado en Cardano</span>
          </div>
        </div>
        <Seguir onClick={next}>Ir a mi tablero</Seguir>
        {canSignReal && (
          <div className="d-center d-mt">
            <button className="d-link" onClick={goChain}>Probar la firma real en preprod</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ── 5A · Tablero ────────────────────────────────────────────────────────────
function Tablero({ demo, next, view }: { demo: Demo; next: () => void; view: ViewRole }) {
  const people = usePeople();
  const owner = view === "propietario";
  const paid = demo.months.filter((m) => m === "ent" || m === "cad").length;
  const due = demo.months.findIndex((m) => m === "pen");
  const v = useCountUp(2025, demo.funded);
  return (
    <div className="d-dash">
      <div className="d-ring">
        <svg viewBox="0 0 128 128" width="210" height="210">
          <circle cx="64" cy="64" r="54" className="fo" />
          <circle cx="64" cy="64" r="54" className="pr" style={{ strokeDashoffset: 34 }} />
        </svg>
        <div className="d-ring-c">
          <b className="d-m">{usd(v)}</b>
          <span className="d-n">tUSD guardados</span>
        </div>
      </div>
      <div>
        <span className="d-tag d-tag-ok">{demo.closed ? "Cerrada" : "Activa"}</span>
        <h1 className="d-h">{owner ? `Garantía de ${people.tenant}` : "Cubre 2,7 meses de alquiler"}</h1>
        <p className="d-s">
          {owner ? "Cubre 2,7 meses de alquiler. Si faltan dos meses seguidos, se libera a tu favor." : "Si cumplís, al final vuelven a vos."}
        </p>
        <Row k={owner ? "Próximo cobro de alquiler" : "Próximo pago"} v={due >= 0 ? `10/${String(((due + 11) % 12) + 1).padStart(2, "0")} · ${RENT}` : "—"} />
        <Row k="Meses al día" v={`${paid} de 12`} />
        <Row k={owner ? "Depositado / costos" : "Pusiste / costos"} v="2.250 / 225" />
        <Row k="Fin del contrato" v={finDe(demo.plazo)} />
        <button className="d-btn d-bt d-mt" onClick={next}>{owner ? "Ver los pagos" : "Ver mis pagos"}</button>
      </div>
    </div>
  );
}

// ── Notificaciones: impagos, vencimientos, reclamos, renovación, finalización ──
type Noti = { id: string; tipo: "imp" | "rev" | "pen" | "ok"; tag: string; txt: string; cuando: string; ir: ScreenId };
function notisDe(demo: Demo, rol: ViewRole, p: People): Noti[] {
  const n: Noti[] = [];
  const imp = demo.months.filter((m) => m === "imp").length;
  const due = demo.months.indexOf("pen");
  if (rol === "inmobiliaria") {
    n.push({ id: "i1", tipo: "imp", tag: "Impago", txt: "Belgrano 1820, 2.º A: dos meses seguidos sin pagar. La liquidación se puede habilitar.", cuando: "hoy", ir: "situacion" });
    n.push({ id: "i2", tipo: "rev", tag: "Reclamo", txt: "Av. Rivadavia 640: Sofía L. abrió una disputa por el pago de abril.", cuando: "ayer", ir: "cartera" });
    n.push({ id: "i3", tipo: "pen", tag: "Propuesta", txt: "Gorriti 4410: falta que el propietario acepte.", cuando: "hace 2 días", ir: "inmo" });
    n.push({ id: "i4", tipo: "ok", tag: "Renovación", txt: "Humboldt 1550: vence en 3 meses. Podés proponer la renovación.", cuando: "hace 3 días", ir: "situacion" });
    return n;
  }
  const yo = rol === "inquilino";
  if (imp) n.push({ id: "imp", tipo: "imp", tag: "Impago", txt: yo ? `Tenés ${imp} ${imp === 1 ? "mes impago" : "meses impagos"}. Con dos seguidos, el dueño puede cobrar la garantía.` : `${p.tenant} tiene ${imp} ${imp === 1 ? "mes impago" : "meses impagos"}.`, cuando: "hoy", ir: "pagos" });
  if (due >= 0) n.push({ id: "vto", tipo: "rev", tag: "Vencimiento", txt: yo ? `El alquiler de ${MONTHS_LONG[due]} vence en 6 días.` : `El alquiler de ${MONTHS_LONG[due]} vence en 6 días.`, cuando: "hoy", ir: "pagos" });
  if (demo.closed === "tenant") n.push({ id: "fin", tipo: "ok", tag: "Finalización", txt: yo ? "Contrato finalizado: volvieron 2.025 tUSD a tu billetera." : `Contrato finalizado: el saldo volvió a ${p.tenant}.`, cuando: "recién", ir: "pagos" });
  else if (demo.months.every((m) => m === "ent")) n.push({ id: "cum", tipo: "ok", tag: "Finalización", txt: "Contrato cumplido: ya se puede finalizar y devolver la garantía.", cuando: "hoy", ir: "pagos" });
  n.push({ id: "ren", tipo: "pen", tag: "Renovación", txt: yo ? `${p.owner} te propone renovar por 24 meses.` : `Podés proponer a ${p.tenant} la renovación del contrato.`, cuando: "hace 2 días", ir: "pagos" });
  n.push({ id: "acp", tipo: "ok", tag: "Firmas", txt: yo ? `${p.owner} aceptó la propuesta GAR-0412.` : `${p.tenant} firmó y depositó la garantía.`, cuando: "28/11", ir: "impago" });
  return n;
}
function Campana({ demo, rol, go }: { demo: Demo; rol: ViewRole; go: (s: ScreenId) => void }) {
  const p = usePeople();
  const [abierto, setAbierto] = useState(false);
  const [leidas, setLeidas] = useState<Record<string, boolean>>({});
  const ref = useRef<HTMLDivElement>(null);
  const lista = notisDe(demo, rol, p);
  const sinLeer = lista.filter((x) => !leidas[x.id]).length;
  useEffect(() => {
    if (!abierto) return;
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setAbierto(false); };
    const k = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    document.addEventListener("mousedown", f);
    window.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", f); window.removeEventListener("keydown", k); };
  }, [abierto]);
  return (
    <div className="d-usu" ref={ref}>
      <button className="d-campana" onClick={() => setAbierto(!abierto)} aria-expanded={abierto} aria-haspopup="true" aria-label={`Notificaciones${sinLeer ? `, ${sinLeer} sin leer` : ""}`}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {sinLeer > 0 && <span className="d-campana-n">{sinLeer}</span>}
      </button>
      {abierto && (
        <div className="d-usu-menu d-notis" role="region" aria-label="Notificaciones">
          <div className="d-flex d-between d-notis-cab">
            <b>Notificaciones</b>
            {sinLeer > 0 && (
              <button className="d-link" onClick={() => setLeidas(Object.fromEntries(lista.map((x) => [x.id, true])))}>Marcar todo como leído</button>
            )}
          </div>
          {lista.map((x) => (
            <button
              key={x.id}
              className={`d-noti ${leidas[x.id] ? "" : "nueva"}`}
              onClick={() => { setLeidas({ ...leidas, [x.id]: true }); setAbierto(false); go(x.ir); }}
            >
              <span className={`d-tag d-tag-${x.tipo}`}>{x.tag}</span>
              <span className="d-noti-txt">{x.txt}</span>
              <small>{x.cuando}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Selector de idioma (fuera de la configuración) ──
function Idioma() {
  const [l, setL] = useState<Lang>(getLang());
  useEffect(() => { iniciarIdioma(); }, []);
  return (
    <div className="d-seg d-idioma" role="group" aria-label="Idioma" data-no-t>
      {(["ES", "EN", "PT"] as Lang[]).map((x) => (
        <button key={x} className={l === x ? "on" : ""} aria-pressed={l === x} onClick={() => { setL(x); setLang(x); }}>{x}</button>
      ))}
    </div>
  );
}

// ── Sin sesión no se muestra la operatoria: primero hay que ingresar ──────────
function Ingreso({ rol, onIngresar, otroRol }: { rol: "inquilino" | "propietario"; onIngresar: (w: "Eternl" | "Lace") => void; otroRol: () => void }) {
  return (
    <div className="d-pad d-ingreso">
      <h1 className="d-h d-h-sm">Ingresá para seguir</h1>
      <p className="d-s">
        {rol === "propietario"
          ? "Para ver y aceptar la propuesta primero tenés que ingresar. Tu cuenta es tu billetera: no hay contraseña."
          : "Para seguir con tu garantía primero tenés que ingresar. Tu cuenta es tu billetera: no hay contraseña."}
      </p>
      <p className="d-n">
        {rol === "propietario"
          ? "Maqueta: entrás como Jorge, el propietario, con datos de ejemplo."
          : "Maqueta: entrás como Lucía con datos de ejemplo."}
      </p>
      {(["Eternl", "Lace"] as const).map((w) => (
        <button key={w} className="d-btn d-bt d-wide" onClick={() => onIngresar(w)}>Ingresar con {w}</button>
      ))}
      <button className="d-btn d-bb d-wide d-link-btn" onClick={otroRol}>Elegir otro rol</button>
    </div>
  );
}

// ── Menú de usuario: avatar, billetera, configuración, ingresar y cerrar sesión ──
function Usuario({ demo, set, rol, nombre, onIngresar, onSalir }: {
  demo: Demo; set: (d: Partial<Demo>) => void; rol: ViewRole | null; nombre: string;
  onIngresar: (w: "Eternl" | "Lace") => void; onSalir: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState<"" | "conf" | "salir" | "ingresar" | "billetera" | "medio">("");
  useEffect(() => {
    const f = () => setModal("medio");
    window.addEventListener("garantia:medio", f);
    return () => window.removeEventListener("garantia:medio", f);
  }, []);
  const [conf, setConf] = useState({ avisos: true, dias: 3, moneda: "USD" });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setMenu(false); };
    const k = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("mousedown", f);
    window.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", f); window.removeEventListener("keydown", k); };
  }, [menu]);
  const foto = rol === "propietario" ? PHOTO.jorge : rol === "inmobiliaria" ? PHOTO.inmo : PHOTO.lucia;
  const conectada = demo.wallet === "Eternl" || demo.wallet === "Lace";
  const abrir = (m: typeof modal) => { setMenu(false); setModal(m); };
  if (!rol)
    return (
      <>
        <button className="d-btn d-bb d-chico d-ingresar" onClick={() => setModal("ingresar")}>Ingresar</button>
        {modal === "ingresar" && createPortal(
          <div className="d-modal-fondo" onClick={() => setModal("")}>
            <div className="d-modal" role="dialog" aria-modal="true" aria-labelledby="d-ing-t" onClick={(e) => e.stopPropagation()}>
              <div className="d-modal-body">
                <p className="d-s" id="d-ing-t">Ingresar a tu garantía</p>
                <p className="d-n">Tu cuenta es tu billetera: no hay contraseña. Maqueta: entrás como Lucía con datos de ejemplo.</p>
                {(["Eternl", "Lace"] as const).map((w) => (
                  <button key={w} className="d-btn d-bb d-wide" onClick={() => { setModal(""); onIngresar(w); }}>Ingresar con {w}</button>
                ))}
                <button className="d-btn d-bb d-wide d-link-btn" onClick={() => setModal("")}>Cancelar</button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      </>
    );
  return (
    <div className="d-usu" ref={ref}>
      <button className="d-usu-btn" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="menu" aria-label={`Cuenta de ${nombre}`}>
        <img src={foto} alt="" />
        <i aria-hidden="true">▾</i>
      </button>
      {menu && (
        <div className="d-usu-menu" role="menu">
          <div className="d-usu-cab">
            <img src={foto} alt="" />
            <div><b>{nombre}</b><small>{ROLE_LABEL[rol]}</small></div>
          </div>
          <div className="d-usu-bill">
            <span>Billetera</span>
            {conectada ? (
              <b>{demo.wallet} · addr_test1…9k2f</b>
            ) : (
              <b className="d-n">Sin conectar</b>
            )}
          </div>
          <button role="menuitem" onClick={() => abrir("billetera")}>{conectada ? "Cambiar o desconectar billetera" : "Conectar billetera"}</button>
          {(rol === "inquilino" || rol === "propietario") && (
            <button role="menuitem" onClick={() => abrir("medio")}>{rol === "propietario" ? "Datos de cobro" : "Medio de pago"}</button>
          )}
          <button role="menuitem" onClick={() => abrir("conf")}>Configuración</button>
          <button role="menuitem" className="salir" onClick={() => abrir("salir")}>Cerrar sesión</button>
        </div>
      )}
      {modal === "billetera" && createPortal(
        <div className="d-modal-fondo" onClick={() => setModal("")}>
          <div className="d-modal d-bil" role="dialog" aria-modal="true" aria-labelledby="d-bil-t" onClick={(e) => e.stopPropagation()}>
            <div className="d-bil-cab">
              <p className="d-s" id="d-bil-t">Billetera</p>
              <button className="d-bil-x" aria-label="Cerrar" onClick={() => setModal("")}>×</button>
            </div>
            <ul className="d-bil-lista">
              {(["Eternl", "Lace"] as const).map((w) => {
                const on = demo.wallet === w;
                return (
                  <li key={w}>
                    <span className="d-bil-ini" aria-hidden="true">{w[0]}</span>
                    <span className="d-bil-nom">
                      <b>{w}</b>
                      <small>{on ? "Conectada · addr_test1…9k2f" : "Sin conectar"}</small>
                    </span>
                    {on ? (
                      <button className="d-link" onClick={() => { set({ wallet: "" }); setModal(""); }}>Desconectar</button>
                    ) : (
                      <button className="d-link" onClick={() => { set({ wallet: w }); setModal(""); }}>Conectar</button>
                    )}
                  </li>
                );
              })}
            </ul>
            <p className="d-n d-bil-pie">Maqueta: no se conecta nada real.</p>
          </div>
        </div>,
        document.body,
      )}
      {modal === "medio" && (rol === "inquilino" || rol === "propietario") && createPortal(
        <div className="d-modal-fondo" onClick={() => setModal("")}>
          <div className="d-modal d-modal-medio" role="dialog" aria-modal="true" aria-labelledby="d-medio-t" onClick={(e) => e.stopPropagation()}>
            <div className="d-modal-body">
              <MedioPago demo={demo} set={set} view={rol} modal />
              <div className="d-flex d-gap d-mt" style={{ justifyContent: "flex-end" }}>
                <button className="d-btn d-bt" onClick={() => setModal("")}>Listo</button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {modal === "conf" && createPortal(
        <div className="d-modal-fondo" onClick={() => setModal("")}>
          <div className="d-modal" role="dialog" aria-modal="true" aria-labelledby="d-conf2-t" onClick={(e) => e.stopPropagation()}>
            <div className="d-modal-body">
              <p className="d-s" id="d-conf2-t">Configuración</p>
              <label className="d-conf-fila">
                <span>Avisos de vencimiento por mail</span>
                <input type="checkbox" checked={conf.avisos} onChange={(e) => setConf({ ...conf, avisos: e.target.checked })} />
              </label>
              <div className="d-conf-fila">
                <span>Avisar antes</span>
                <div className="d-seg">
                  {[1, 3, 5].map((d) => (
                    <button key={d} className={conf.dias === d ? "on" : ""} disabled={!conf.avisos} onClick={() => setConf({ ...conf, dias: d })}>{d} {d === 1 ? "día" : "días"}</button>
                  ))}
                </div>
              </div>
              <div className="d-conf-fila">
                <span>Mostrar montos en</span>
                <div className="d-seg">
                  {["USD", "ARS"].map((x) => (
                    <button key={x} className={conf.moneda === x ? "on" : ""} onClick={() => setConf({ ...conf, moneda: x })}>{x}</button>
                  ))}
                </div>
              </div>
              <p className="d-n">Maqueta: estas preferencias no cambian nada todavía.</p>
              <div className="d-flex d-gap d-mt">
                <button className="d-btn d-bb" onClick={() => setModal("")}>Cancelar</button>
                <button className="d-btn d-bt" onClick={() => setModal("")}>Guardar</button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
      {modal === "salir" && (
        <Confirmar
          title="¿Cerrar sesión?"
          text="Se desconecta tu billetera y volvés al inicio. Los datos de ejemplo de este navegador se borran."
          ok="Sí, cerrar sesión"
          onOk={() => { setModal(""); onSalir(); }}
          onCancel={() => setModal("")}
        />
      )}
    </div>
  );
}

// ── Confirmación común: modal centrado con fondo oscuro, Cancelar / Confirmar ──
function Confirmar({ title, text, ok = "Confirmar", onOk, onCancel }: {
  title: string; text: ReactNode; ok?: string; onOk: () => void; onCancel: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel]);
  return createPortal(
    <div className="d-modal-fondo" onClick={onCancel}>
      <div className="d-modal" role="alertdialog" aria-modal="true" aria-labelledby="d-conf-t" onClick={(e) => e.stopPropagation()}>
        <div className="d-modal-body">
          <p className="d-s" id="d-conf-t">{title}</p>
          <div className="d-n">{text}</div>
          <div className="d-flex d-gap d-mt">
            <button className="d-btn d-bb" autoFocus onClick={onCancel}>Cancelar</button>
            <button className="d-btn d-bt" onClick={onOk}>{ok}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ── Ventana simulada de la billetera (conectar → revisar y firmar → listo) ──
function WalletModal({ demo, set, amount, concept, costs, done = "Pago enviado", signLabel = "Firmar", onDone, onClose }: {
  demo: Demo; set: (d: Partial<Demo>) => void; amount: string; concept: string; costs?: string; done?: string; signLabel?: string; onDone: () => void; onClose: () => void;
}) {
  const named = demo.wallet === "Eternl" || demo.wallet === "Lace";
  const [wallet, setWallet] = useState<"Eternl" | "Lace" | "">(named ? (demo.wallet as "Eternl" | "Lace") : "");
  const [step, setStep] = useState<"pick" | "connect" | "connecting" | "sign" | "busy" | "ok">(named ? "sign" : "pick");
  const waiting = step === "busy" || step === "connecting";
  useEffect(() => {
    if (step === "busy") {
      const t = setTimeout(() => { setStep("ok"); toast.ok(done, "Registrado en Cardano (maqueta)."); }, 1400);
      return () => clearTimeout(t);
    }
    if (step === "connecting") {
      const t = setTimeout(() => {
        const w = wallet || "Eternl";
        set({ wallet: w });
        setStep("sign");
        toast.ok(`Billetera conectada: ${w}`, "Red de prueba (maqueta).");
      }, 900);
      return () => clearTimeout(t);
    }
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancel = (what: string) => { toast.info(what, "No se firmó ni se movió nada."); onClose(); };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && !waiting && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [step, onClose]);
  return createPortal(
    <div className="d-modal-fondo" onClick={() => !waiting && onClose()}>
      <div className="d-modal" role="dialog" aria-modal="true" aria-label="Billetera" onClick={(e) => e.stopPropagation()}>
        <div className="d-modal-top">
          <b>{wallet || "Elegí tu billetera"}</b>
          <span className="d-n">preprod · maqueta</span>
        </div>
        {step === "pick" && (
          <div className="d-modal-body">
            <p className="d-s">¿Con qué billetera seguís?</p>
            {(["Eternl", "Lace"] as const).map((w) => (
              <button key={w} className="d-btn d-bb d-wide" onClick={() => { setWallet(w); setStep("connect"); }}>{w}</button>
            ))}
          </div>
        )}
        {(step === "connect" || step === "connecting") && (
          <div className="d-modal-body">
            <div className="d-modal-sitio"><Key size={26} /><div><b>Garantía en Cardano</b><span className="d-n">quiere conectarse a tu billetera</span></div></div>
            <p className="d-n">Va a ver tu dirección y pedirte que firmes. No puede mover fondos sin tu firma.</p>
            <div className="d-flex d-gap">
              <button className="d-btn d-bb" disabled={waiting} onClick={() => cancel("Conexión cancelada")}>Cancelar</button>
              <button className="d-btn d-bt t-con" disabled={waiting} aria-busy={waiting} onClick={() => setStep("connecting")}>
                {waiting ? <><Spinner /> Conectando…</> : "Conectar"}
              </button>
            </div>
          </div>
        )}
        {(step === "sign" || step === "busy") && (
          <div className="d-modal-body">
            <p className="d-s">Revisá y firmá</p>
            <Row k="Enviás" v={amount} strong />
            <Row k="Concepto" v={concept} />
            <Row k="Destino" v="Contrato de la garantía · addr_test1…9k2f" />
            {costs ? (
              <>
                <Row k="Costos externos" v={costs} />
                <p className="d-n">Es lo que cobran la red de Cardano y la conversión.</p>
              </>
            ) : (
              <Row k="Comisión de red" v="≈ 0,18 tADA" />
            )}
            <div className="d-flex d-gap d-mt">
              <button className="d-btn d-bb" disabled={waiting} onClick={() => cancel("Firma rechazada")}>Rechazar</button>
              <button className="d-btn d-bt t-con" disabled={waiting} aria-busy={waiting} onClick={() => setStep("busy")}>
                {waiting ? <><Spinner /> Firmando…</> : signLabel}
              </button>
            </div>
          </div>
        )}
        {step === "ok" && (
          <div className="d-modal-body d-center">
            <div className="d-modal-ok">✓</div>
            <p className="d-s">{done}</p>
            <p className="d-n">Queda registrado en Cardano y se confirma en unos segundos.</p>
            <button className="d-btn d-bt d-wide" onClick={() => { onDone(); onClose(); }}>Listo</button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

// ── 6A · Pagos ──────────────────────────────────────────────────────────────
function DatosCobro({ demo, set }: { demo: Demo; set: (d: Partial<Demo>) => void }) {
  const tipo = demo.cobraEn;
  const actual = tipo === "cripto" ? null : demo.cuenta[tipo];
  const [editar, setEditar] = useState(false);
  const [clave, setClave] = useState("");
  const [titular, setTitular] = useState("");
  const [dir, setDir] = useState("");
  const [tried, setTried] = useState(false);
  const [pide, setPide] = useState(false);
  useEffect(() => { setEditar(false); setTried(false); }, [tipo]);
  const abrir = () => {
    setClave(actual?.clave ?? ""); setTitular(actual?.titular ?? ""); setDir(demo.cuenta.cripto); setTried(false); setEditar(true);
  };
  const okClave = claveOk(clave.trim()), okTit = titular.trim().length >= 3;
  const okDir = /^addr(_test)?1[0-9a-z…]{6,}$/.test(dir.trim());
  const valido = tipo === "cripto" ? okDir : okClave && okTit;
  const moneda = tipo === "usd" ? "Dólares (USD)" : "Pesos (ARS)";
  const monedaTxt = tipo === "usd" ? "dólares" : "pesos";
  const guardar = () => {
    if (tipo === "cripto") set({ cuenta: { ...demo.cuenta, cripto: dir.trim() } });
    else set({ cuenta: { ...demo.cuenta, [tipo]: { clave: clave.trim(), titular: titular.trim() } } });
    setPide(false); setEditar(false);
  };
  return (
    <div className="d-cobro">
      {!editar ? (
        <div className="d-cobro-ver">
          {tipo === "cripto" ? (
            <span><span className="d-n">Billetera</span> <b><code>{demo.cuenta.cripto}</code></b></span>
          ) : actual ? (
            <span><span className="d-n">Cuenta en {moneda}</span> <b>{enmascarar(actual.clave)}</b> <span className="d-n">· {actual.titular}</span></span>
          ) : (
            <span className="d-n">Falta la cuenta en {monedaTxt} a la que te llega el alquiler.</span>
          )}
          <button className="d-link" onClick={abrir}>{tipo === "cripto" || actual ? "Cambiar" : "Agregar cuenta"}</button>
        </div>
      ) : (
        <form className="d-cobro-form" onSubmit={(e) => { e.preventDefault(); setTried(true); if (valido) setPide(true); }} noValidate>
          {tipo === "cripto" ? (
            <label>
              <span>Dirección de tu billetera de Cardano</span>
              <input value={dir} onChange={(e) => setDir(e.target.value)} placeholder="addr_test1…" spellCheck={false} aria-invalid={tried && !okDir} />
              {tried && !okDir && <small className="d-error" role="alert">Tiene que empezar con addr1 o addr_test1.</small>}
            </label>
          ) : (
            <>
              <label>
                <span>CBU, CVU o alias</span>
                <input value={clave} onChange={(e) => setClave(e.target.value)} placeholder="22 números o un alias" inputMode="text" spellCheck={false} aria-invalid={tried && !okClave} />
                {tried && !okClave && <small className="d-error" role="alert">Escribí los 22 números del CBU o CVU, o un alias de 6 a 20 caracteres.</small>}
              </label>
              <label>
                <span>Titular de la cuenta</span>
                <input value={titular} onChange={(e) => setTitular(e.target.value)} placeholder="Nombre y apellido" aria-invalid={tried && !okTit} />
                {tried && !okTit && <small className="d-error" role="alert">Escribí el nombre del titular.</small>}
              </label>
              <label>
                <span>Moneda de la cuenta</span>
                <input value={moneda} readOnly aria-readonly="true" />
              </label>
            </>
          )}
          <div className="d-cobro-acc">
            <button type="button" className="d-btn d-bb d-chico" onClick={() => setEditar(false)}>Cancelar</button>
            <button type="submit" className="d-btn d-bt d-chico">Guardar</button>
          </div>
          <p className="d-n d-cobro-nota">Maqueta: usá datos de ejemplo, no tu cuenta real. No se guarda en ningún servidor.</p>
        </form>
      )}
      {pide && (
        <Confirmar
          title="¿Guardar los datos de cobro?"
          text={tipo === "cripto"
            ? <>Los próximos alquileres te llegan a <b>{dir.trim()}</b>.</>
            : <>Los próximos alquileres te llegan en {monedaTxt} a <b>{enmascarar(clave.trim())}</b>, a nombre de {titular.trim()}.</>}
          ok="Sí, guardar"
          onOk={guardar}
          onCancel={() => setPide(false)}
        />
      )}
    </div>
  );
}

// Conectar el medio elegido (simulado): cuenta bancaria vía proveedor, tarjeta o billetera.
const CONECTAR: Record<PagaCon, { que: string; como: string; listo: string }> = {
  ars: { que: "tu cuenta en pesos", como: "Te damos un CVU propio del contrato. Cuando transferís, el proveedor de pagos avisa solo qué mes se pagó y queda registrado en Cardano.", listo: "CVU del contrato 0000…4127" },
  usd: { que: "tu cuenta en dólares", como: "Te damos un CVU en dólares propio del contrato. Cuando transferís, el proveedor de pagos avisa solo qué mes se pagó y queda registrado en Cardano.", listo: "CVU en dólares 0000…8830" },
  tarjeta: { que: "tu tarjeta de débito", como: "La cargás en la página segura del proveedor de pagos, no acá. Cada mes se debita y queda registrado en Cardano.", listo: "Débito ··· 0000 (ejemplo)" },
  cripto: { que: "tu billetera de Cardano", como: "Firmás cada pago desde tu billetera. No puede mover fondos sin tu firma.", listo: "Eternl · addr_test1…9k2f" },
};
function Conectar({ demo, set }: { demo: Demo; set: (d: Partial<Demo>) => void }) {
  const m = demo.pagaCon;
  const ok = demo.conectado[m];
  const [pide, setPide] = useState(false);
  return (
    <div className="d-cobro-ver d-conectar">
      <span>{ok ? <><span className="d-n">Conectado</span> <b>{ok}</b></> : <span className="d-n">Falta conectar {CONECTAR[m].que}.</span>}</span>
      {ok ? (
        <button className="d-link" onClick={() => set({ conectado: { ...demo.conectado, [m]: undefined } })}>Desconectar</button>
      ) : (
        <button className="d-btn d-bt d-chico" onClick={() => setPide(true)}>Conectar</button>
      )}
      {pide && (
        <Confirmar
          title={`¿Conectar ${CONECTAR[m].que}?`}
          text={<>{CONECTAR[m].como} Maqueta: simulado, no se conecta nada real.</>}
          ok="Sí, conectar"
          onOk={() => {
            set({ conectado: { ...demo.conectado, [m]: CONECTAR[m].listo }, ...(m === "cripto" && !demo.wallet ? { wallet: "Eternl" as const } : {}) });
            setPide(false);
          }}
          onCancel={() => setPide(false)}
        />
      )}
    </div>
  );
}

function MedioPago({ demo, set, view, modal }: { demo: Demo; set: (d: Partial<Demo>) => void; view: ViewRole; modal?: boolean }) {
  const people = usePeople();
  const dueno = view === "propietario";
  return (
    <div className={modal ? "" : "d-pad"}>
      {modal ? (
        <p className="d-s" id="d-medio-t">{dueno ? "Datos de cobro del alquiler" : "Medio de pago del alquiler"}</p>
      ) : (
        <h1 className="d-h d-h-sm">{dueno ? "Datos de cobro del alquiler" : "Medio de pago del alquiler"}</h1>
      )}
      <p className="d-n d-aparte">
        Esto no es parte de la garantía. La garantía se depositó una sola vez y queda guardada en Cardano; acá se configura cómo se paga y se cobra el alquiler de cada mes. Lo podés cambiar cuando quieras.
      </p>
      {dueno ? (
        <>
          <div className="d-pagacon">
            <span className="d-n">Cobrás en</span>
            <div className="d-seg">
              {(Object.keys(COBRA) as CobraEn[]).map((x) => (
                <button key={x} className={demo.cobraEn === x ? "on" : ""} aria-pressed={demo.cobraEn === x} onClick={() => set({ cobraEn: x })}>{COBRA[x].l}</button>
              ))}
            </div>
          </div>
          <p className="d-n d-pagacon-nota">{people.tenant} paga con lo que quiera; la conversión se hace sola y te llega en lo que elijas.</p>
          <DatosCobro demo={demo} set={set} />
        </>
      ) : (
        <>
          <div className="d-pagacon">
            <span className="d-n">Pagás con</span>
            <div className="d-seg">
              {(Object.keys(PAGA) as PagaCon[]).map((x) => (
                <button key={x} className={demo.pagaCon === x ? "on" : ""} aria-pressed={demo.pagaCon === x} onClick={() => set({ pagaCon: x })}>{PAGA[x].l}</button>
              ))}
            </div>
          </div>
          <p className="d-n d-pagacon-nota">
            Cada mes pagás <b>{PAGA[demo.pagaCon].monto(RENT)}</b>. Cotización de ejemplo.
          </p>
          <Conectar demo={demo} set={set} />
        </>
      )}
    </div>
  );
}

function PagoModal({ mes, def, onOk, onCancel }: { mes: string; def: PagaCon; onOk: (m: PagaCon) => void; onCancel: () => void }) {
  const [m, setM] = useState<PagaCon>(def);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel]);
  return createPortal(
    <div className="d-modal-fondo" onClick={onCancel}>
      <div className="d-modal d-modal-pago" role="dialog" aria-modal="true" aria-labelledby="d-pago-t" onClick={(e) => e.stopPropagation()}>
        <div className="d-modal-body">
          <p className="d-s" id="d-pago-t">Pagar el alquiler de {mes}</p>
          <fieldset className="d-medios">
            <legend className="d-n">Medio de pago</legend>
            {(Object.keys(PAGA) as PagaCon[]).map((x) => (
              <label key={x} className={`d-medio ${m === x ? "on" : ""}`}>
                <input type="radio" name="d-medio" checked={m === x} onChange={() => setM(x)} />
                <span className="d-medio-n">{PAGA[x].medio}{x === def && <small className="d-medio-def">Predeterminado</small>}</span>
                <b>{PAGA[x].monto(RENT)}</b>
              </label>
            ))}
          </fieldset>
          <p className="d-n">Queda registrado en Cardano. Cotización y costos de ejemplo: ≈ 9,40 USD de conversión. Otro medio vale solo para este pago.</p>
          <div className="d-flex d-gap d-mt">
            <button className="d-btn d-bb" onClick={onCancel}>Cancelar</button>
            <button className="d-btn d-bt d-pagar-btn" autoFocus onClick={() => onOk(m)}>{m === "cripto" ? "Seguir a la billetera" : `Pagar ${PAGA[m].monto(RENT)}`}</button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Pagos({ demo, set, view, goEnd, goMedio }: { demo: Demo; set: (d: Partial<Demo>) => void; next: () => void; view: ViewRole; goEnd: () => void; goMedio: () => void }) {
  const people = usePeople();
  const tenant = view === "inquilino";
  const [paying, setPaying] = useState(false);
  // El mismo pago se nombra distinto según quién mira: registrado en Cardano = ya cumplió quien alquila.
  const label: Partial<Record<MonthState, string>> =
    tenant ? { cad: "Pagado · esperando depósito al dueño", ent: "Pagado" }
    : view === "propietario" ? { cad: "En camino a tu cuenta", ent: "Cobrado" }
    : { cad: "Esperando depósito al dueño", ent: "Cobrado por el dueño" };
  const due = demo.months.findIndex((m) => m === "pen");
  const ok = !demo.months.includes("imp");
  const impagos = demo.months.filter((m) => m === "imp").length;
  // Se paga siempre el mes más viejo: primero los impagos, después el que vence.
  const firstImp = demo.months.indexOf("imp");
  const porPagar = firstImp >= 0 ? firstImp : due;
  const [sel, setSel] = useState<number | null>(porPagar >= 0 ? porPagar : null);
  const cumplido = demo.months.every((m) => m === "ent");
  const finalizado = demo.closed === "tenant";
  const [renovar, setRenovar] = useState(false);
  const [renPlazo, setRenPlazo] = useState(24);
  const [renOk, setRenOk] = useState(false);
  const [pide, setPide] = useState<"" | "fin" | "ren">("");
  const [firmar, setFirmar] = useState(false);
  useEffect(() => { if (!paying) setFirmar(false); }, [paying]);
  const otraParte = tenant ? people.owner : view === "propietario" ? people.tenant : `${people.tenant} y ${people.owner}`;
  const selOk = sel !== null && demo.months[sel] !== "fut";
  // Datos de ejemplo de cada pago: mes k del contrato (diciembre 2026 = 0).
  const pagoDe = (k: number) => {
    const mes = (11 + k) % 12, anio = k === 0 ? 2026 : 2027;
    const dd = (d: number, m = mes, y = anio) => `${String(d).padStart(2, "0")}/${String(m + 1).padStart(2, "0")}/${y}`;
    const dia = 3 + (k * 3) % 6;
    // Meses de ejemplo con distintos medios; el último pagado usa el medio elegido.
    const ult = demo.months.lastIndexOf("cad") >= 0 ? demo.months.lastIndexOf("cad") : demo.months.lastIndexOf("ent");
    const pc: PagaCon = k === ult ? demo.pagaCon : (["ars", "usd", "tarjeta", "cripto"] as const)[k % 4];
    return {
      fecha: dd(dia),
      llegada: demo.months[k] === "ent" ? `${dd(dia + 2)} · ${COBRA[demo.cobraEn].monto(RENT)}` : "en camino",
      medio: PAGA[pc].medio,
      moneda: `${PAGA[pc].monto(RENT)} → ${usd(RENT)} tUSD`,
      tx: `${(0x5a3c + k * 0x1f7).toString(16)}…${(0xb21 + k * 0x3d).toString(16)}`,
    };
  };
  function pay() {
    if (porPagar < 0) return;
    setSel(porPagar);
    if (firstImp >= 0) {
      set({ months: demo.months.map((s, k): MonthState => (k === firstImp ? "cad" : s)) });
      return;
    }
    const m = demo.months.map((s, k): MonthState => {
      if (s === "cad") return "ent";
      if (k === due) return "cad";
      if (k === due + 1 && s === "fut") return "pen";
      return s;
    });
    set({ months: m });
  }
  return (
    <div className="d-pad">
      <div className="d-flex d-between">
        <h1 className="d-h d-h-sm">{tenant ? "Tus pagos" : `Pagos de ${people.tenant}`} · 2026/27</h1>
        <span className={`d-tag ${ok ? "d-tag-ok" : "d-tag-imp"}`}>{ok ? "Al día" : "Con impagos"}</span>
      </div>
      <div className="d-pago-res">
        <div>
          <span>Mes actual</span>
          <b className="d-cap">{due >= 0 ? MONTHS_LONG[due] : "—"}</b>
          <small>{due >= 0 ? "vence el 10" : "sin pagos pendientes"}</small>
        </div>
        <div>
          <span>Monto del mes</span>
          <b>{usd(RENT)} tUSD</b>
          <small>alquiler del Depto 4.º B</small>
        </div>
        <div className={impagos ? "deuda" : ""}>
          <span>Deuda pendiente</span>
          <b>{impagos ? `${usd(impagos * RENT)} tUSD` : "0 tUSD"}</b>
          <small>{impagos ? `${impagos} ${impagos === 1 ? "mes impago" : "meses impagos"}` : "al día"}</small>
        </div>
      </div>
      {view === "propietario" && (
        <div className="d-pagacon d-cobraen">
          <span className="d-n">Cobrás en</span> <b>{COBRA[demo.cobraEn].largo.replace("su ", "tu ")}</b>
          <button className="d-link" onClick={goMedio}>Cambiar</button>
        </div>
      )}
      <div className="d-cal">
        {demo.months.map((s, k) =>
          s !== "fut" ? (
            <button
              key={k}
              className={`e-${s} d-cal-click ${sel === k ? "sel" : ""} ${k === due ? "d-pulso" : ""}`}
              onClick={() => setSel(sel === k ? null : k)}
              aria-expanded={sel === k}
              aria-controls="d-pago-det"
              title={s === "pen" || s === "imp" ? "Ver y pagar" : "Ver el detalle del pago"}
            >
              {MONTHS[k]}
              <small>{k === due ? "Vence el 10" : label[s] ?? MONTH_LABEL[s]}</small>
            </button>
          ) : (
            <div key={k} className={`e-${s} ${k === due ? "d-pulso" : ""}`}>
              {MONTHS[k]}
              <small>{k === due ? "Vence el 10" : label[s] ?? MONTH_LABEL[s]}</small>
            </div>
          ),
        )}
      </div>
      {cumplido && (
        <div className={`d-fin d-sube ${finalizado ? "ok" : ""}`} role="region" aria-label="Fin del contrato">
          {finalizado ? (
            <>
              <b>✓ Contrato finalizado · devolución confirmada</b>
              <p>Volvieron <strong>2.025 tUSD</strong> a {people.tenant}, en una sola transacción · <code>tx 7c1e…04ab</code></p>
            </>
          ) : (
            <>
              <b>Contrato cumplido · 12 de 12 meses pagados</b>
              <p>
                {tenant
                  ? "Al finalizarlo, el saldo guardado vuelve a vos: 2.025 tUSD."
                  : `Al finalizarlo, el saldo guardado vuelve a ${people.tenant}: 2.025 tUSD.`}
              </p>
            </>
          )}
          <div className="d-fin-acc">
            {finalizado ? (
              <button className="d-btn d-bb" onClick={goEnd}>Ver la devolución</button>
            ) : (
              <button className="d-btn d-bt" onClick={() => setPide("fin")}>Finalizar contrato</button>
            )}
            <button className={`d-btn ${finalizado ? "d-bt" : "d-bb"}`} onClick={() => { setRenovar(!renovar); setRenOk(false); }} aria-expanded={renovar}>
              Proponer renovación
            </button>
          </div>
          {renovar && (
            <div className="d-fin-ren">
              {renOk ? (
                <p className="d-n">Propuesta de renovación por {renPlazo} meses enviada a {otraParte}. Maqueta: no se envía nada real.</p>
              ) : (
                <>
                  <span className="d-n">Plazo de la renovación</span>
                  <div className="d-seg">
                    {[12, 24, 36].map((m) => (
                      <button key={m} className={renPlazo === m ? "on" : ""} onClick={() => setRenPlazo(m)}>{m} meses</button>
                    ))}
                  </div>
                  <button className="d-btn d-bt d-chico" onClick={() => setPide("ren")}>Enviar propuesta</button>
                </>
              )}
            </div>
          )}
        </div>
      )}
      {pide === "fin" && (
        <Confirmar
          title="¿Finalizar el contrato?"
          text={<>Se cierra la garantía y los <b>2.025 tUSD</b> guardados vuelven a {people.tenant} en una sola transacción. No se puede deshacer.</>}
          ok="Sí, finalizar"
          onOk={() => { set({ closed: "tenant" }); setPide(""); }}
          onCancel={() => setPide("")}
        />
      )}
      {pide === "ren" && (
        <Confirmar
          title="¿Enviar la propuesta de renovación?"
          text={<>Le llega a {otraParte} una propuesta por <b>{renPlazo} meses</b> con las mismas reglas. Hasta que la acepte, no cambia nada.</>}
          ok="Sí, enviar"
          onOk={() => { setRenOk(true); setPide(""); }}
          onCancel={() => setPide("")}
        />
      )}
      {selOk && sel !== null && (demo.months[sel] === "pen" || demo.months[sel] === "imp") && (
        <div className="d-pago-det d-sube" id="d-pago-det" role="region" aria-label={`Pago de ${MONTHS_LONG[sel]}`}>
          <div className="d-flex d-between">
            <b className="d-cap">{`Alquiler de ${MONTHS_LONG[sel]}`}</b>
            <button className="d-reloj-x" onClick={() => setSel(null)} aria-label="Cerrar el detalle">×</button>
          </div>
          <div className="d-pago-det-g">
            <div><span>Estado</span><b className={demo.months[sel] === "imp" ? "d-rojo" : ""}>{demo.months[sel] === "imp" ? "Impago acreditado" : "Pendiente"}</b></div>
            <div><span>Vence</span><b>{`10/${String(((11 + sel) % 12) + 1).padStart(2, "0")}/${sel === 0 ? 2026 : 2027}`}</b></div>
            <div><span>A pagar</span><b>{usd(RENT)} tUSD</b></div>
          </div>
          {tenant ? (
            sel === porPagar ? (
              <>
                <div className="d-pagacon">
                  <span className="d-n">Pagás con</span> <b>{PAGA[demo.pagaCon].medio}</b>
                  <button className="d-link" onClick={goMedio}>Cambiar</button>                </div>
                <p className="d-n d-pagacon-nota">
                  Pagás <b>{PAGA[demo.pagaCon].monto(RENT)}</b>.
                </p>
                <div className="d-pago-acc">
                  <button className="d-btn d-bt" onClick={() => setPaying(true)}>Pagar</button>
                </div>
              </>
            ) : (
              <p className="d-n">Primero se paga el mes más viejo: {MONTHS_LONG[porPagar]}.</p>
            )
          ) : (
            <p className="d-n">Lo paga {people.tenant}. {view === "propietario" ? `Te llega en ${COBRA[demo.cobraEn].largo.replace("su ", "tu ")} cuando se confirma.` : ""}</p>
          )}
        </div>
      )}
      {selOk && sel !== null && (demo.months[sel] === "ent" || demo.months[sel] === "cad") && (() => {
        const d = pagoDe(sel);
        return (
          <div className="d-pago-det d-sube" id="d-pago-det" role="region" aria-label={`Pago de ${MONTHS_LONG[sel]}`}>
            <div className="d-flex d-between">
              <b className="d-cap">Pago de {MONTHS_LONG[sel]}</b>
              <button className="d-reloj-x" onClick={() => setSel(null)} aria-label="Cerrar el detalle">×</button>
            </div>
            <div className="d-pago-det-g">
              <div><span>Fecha de pago</span><b>{d.fecha}</b></div>
              <div><span>Pagado</span><b>{usd(RENT)} tUSD</b></div>
              <div><span>Conversión</span><b>{d.moneda}</b></div>
              <div><span>Medio</span><b>{d.medio}</b></div>
              <div><span>{view === "propietario" ? "Llegó a tu cuenta" : "Llegó al dueño"}</span><b>{d.llegada}</b></div>
              <div><span>Transacción</span><b><code>tx {d.tx}</code></b></div>
            </div>
          </div>
        );
      })()}
      <div className="d-ley">
        <span><i className="e-pen" />Pendiente</span>
        <span><i className="e-cad" />{label.cad}</span>
        <span><i className="e-ent" />{label.ent}</span>
        <span><i className="e-imp" />Impago acreditado</span>
      </div>
      {paying && porPagar >= 0 && !firmar && (
        <PagoModal
          mes={MONTHS_LONG[porPagar]}
          def={demo.pagaCon}
          onCancel={() => setPaying(false)}
          onOk={(m) => {
            if (m === "cripto") { setFirmar(true); return; }
            setPaying(false);
            pay();
          }}
        />
      )}
      {paying && porPagar >= 0 && firmar && (
        <WalletModal
          demo={demo}
          set={set}
          amount={`${RENT} tUSD`}
          concept={`Alquiler de ${MONTHS_LONG[porPagar]} · Depto 4.º B`}
          costs="≈ 9,40 USD de red y conversión"
          signLabel="Firmar y pagar"
          onDone={pay}
          onClose={() => { setPaying(false); setFirmar(false); }}
        />
      )}
    </div>
  );
}

// ── 7A · Regla de impago ────────────────────────────────────────────────────
function rule(unpaid: boolean[], p: People) {
  const total = unpaid.filter(Boolean).length;
  const seguidos = unpaid.some((u, k) => k > 0 && u && unpaid[k - 1]);
  if (seguidos)
    return {
      cls: "imp",
      t: "Se habilita la liquidación",
      d: `Hay dos meses seguidos impagos. Si están acreditados y no hay disputa, ${p.owner} cobra los 2.025, una sola vez.`,
    };
  if (total > 1) return { cls: "rev", t: "No se habilita: no son seguidos", d: "Hay impagos, pero separados. La regla pide dos meses consecutivos." };
  if (total === 1) return { cls: "rev", t: "Un impago solo no alcanza", d: `${p.tenant} recibe un aviso para ponerse al día. La garantía sigue intacta.` };
  return { cls: "ok", t: "Todo al día", d: `Al terminar, los 2.025 vuelven a ${p.tenant}.` };
}
function Impago({ demo, set, next }: { demo: Demo; set: (d: Partial<Demo>) => void; next: () => void }) {
  // Los pagos se aplican siempre al mes más viejo: no puede quedar un mes suelto sin pagar.
  // Se elige desde qué mes se deja de pagar; ese mes y los siguientes quedan impagos.
  const [from, setFrom] = useState<number | null>(MONTHS.length - 2);
  const unpaid = MONTHS.map((_, k) => from !== null && k >= from);
  const p = usePeople();
  const r = rule(unpaid, p);
  const imp = demo.months.filter((m) => m === "imp").length;
  const status =
    demo.closed === "tenant" ? { cls: "ok", t: `Cerrada · el saldo volvió a ${p.tenant}` }
    : demo.closed === "owner" ? { cls: "imp", t: `Cerrada · liquidada a ${p.owner}` }
    : imp >= 2 ? { cls: "imp", t: "Liquidación habilitada" }
    : imp === 1 ? { cls: "rev", t: "Con un impago" }
    : demo.funded ? { cls: "ok", t: "Activa · al día" }
    : demo.accepted ? { cls: "rev", t: "Esperando el depósito" }
    : { cls: "rev", t: "Pendiente de firma" };
  const reglas = [
    `Si se cumple el contrato, el saldo guardado vuelve a ${p.tenant} al terminar.`,
    `${p.owner} cobra solo si faltan dos meses seguidos de alquiler, acreditados por 2 de 3 verificadores independientes.`,
    "Un solo mes sin pagar no alcanza. Cada pago cubre primero el mes más viejo.",
    "Se cobra una sola vez y entero: sin pagos parciales ni doble cobro.",
    "Con una disputa abierta, la plata no se libera hasta resolverla.",
    "Si nadie reclama antes de la fecha de fin, el saldo vuelve solo a quien lo depositó.",
    `Ni ${p.agency} ni nosotros podemos mover la plata por fuera de estas reglas.`,
  ];
  return (
    <div className="d-pad">
      <div className="d-flex d-between">
        <div>
          <h1 className="d-h d-h-sm">Acuerdo GAR-0412</h1>
          <p className="d-n">Depto 4.º B · garantía en Cardano</p>
        </div>
        <span className={`d-tag d-tag-${status.cls === "ok" ? "ok" : status.cls === "imp" ? "imp" : "rev"}`}>{status.t}</span>
      </div>
      <div className="d-acuerdo">
        <div><span>Inicio</span><b>01/12/2026</b></div>
        <div><span>Fin</span><b>{finDe(demo.plazo)} · {demo.plazo} meses</b></div>
        <div><span>Inquilino/a</span><b>{p.tenant}</b></div>
        <div><span>Propietario/a</span><b>{p.owner}</b></div>
        <div><span>Inmobiliaria</span><b>{p.agency}</b></div>
        <div className="d-ancho2"><span>Garantía</span><b>2.250 depositados · 2.025 guardados · cubre 2,7 meses</b></div>
        <div><span>Firmas</span><b>{demo.accepted ? `${p.tenant} y ${p.owner}` : "Pendientes"}</b></div>
      </div>
      <h2 className="d-h3">Reglas</h2>
      <ol className="d-reglas">
        {reglas.map((x) => <li key={x}>{x}</li>)}
      </ol>
      <details className="d-probar">
      <summary>Probar la regla de impago</summary>
      <p className="d-s">Tocá desde qué mes se deja de pagar.</p>
      <div className="d-cal">
        {MONTHS.map((m, k) => (
          <button
            key={m}
            className={`d-mes e-${unpaid[k] ? "imp" : "ent"}`}
            aria-pressed={unpaid[k]}
            onClick={() => setFrom(from === k ? null : k)}
          >
            {m}
            <small>{unpaid[k] ? "impago" : "pagado"}</small>
          </button>
        ))}
      </div>
      <div className={`d-out d-out-${r.cls}`} role="status">
        <b>{r.t}</b>
        <span>{r.d}</span>
      </div>
      <p className="d-n">Los impagos los acreditan 2 de 3 verificadores independientes antes de cualquier cobro.</p>
      {r.cls === "imp" && (
        <button
          className="d-btn d-bn d-mt"
          onClick={() => {
            set({ months: MONTHS.map((_, k): MonthState => (unpaid[k] ? "imp" : "ent")) });
            next();
          }}
        >
          Ver la liquidación como {p.owner}
        </button>
      )}
      </details>
    </div>
  );
}

// ── 8B · Liquidación (mantener apretado) ────────────────────────────────────
function Liquidar({ demo, set, back }: { demo: Demo; set: (d: Partial<Demo>) => void; next: () => void; back: () => void }) {
  const people = usePeople();
  const [p, setP] = useState(demo.closed === "owner" ? 100 : 0);
  const timer = useRef<number | null>(null);
  const done = p >= 100;
  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    if (!done) setP(0);
  };
  const start = () => {
    if (done || timer.current) return;
    timer.current = window.setInterval(() => {
      setP((x) => {
        const n = x + 5;
        if (n >= 100 && timer.current) {
          window.clearInterval(timer.current);
          timer.current = null;
        }
        return Math.min(100, n);
      });
    }, 100);
  };
  useEffect(() => {
    if (done && demo.closed !== "owner") set({ closed: "owner" });
  }, [done, demo.closed, set]);
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); }, []);

  const imp = demo.months.map((m, k) => (m === "imp" ? MONTHS_LONG[k] : null)).filter(Boolean);
  return (
    <div className="d-pad">
      <span className="d-tag d-tag-imp">Esto no se puede deshacer</span>
      <h1 className="d-h">{done ? "Recibiste el saldo de la garantía" : `Cobrar la garantía de ${people.tenant}`}</h1>
      <Row k="Impagos seguidos acreditados" v={imp.length ? imp.join(" y ") : "junio y julio"} />
      <Row k="Revisión" v="sin disputas abiertas" />
      <Row k="Recibís" v="2.025 tUSD, todo el saldo" strong />
      <Row k="Te debían" v="1.500 (2 meses) · quedan cubiertos" />
      {!done ? (
        <button
          className="d-btn d-bt d-wide d-hold d-mt"
          onPointerDown={start}
          onPointerUp={stop}
          onPointerLeave={stop}
          onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); start(); } }}
          onKeyUp={stop}
        >
          <b style={{ width: `${p}%` }} />
          <span>Mantené apretado para cobrar</span>
        </button>
      ) : (
        <div className="d-flex d-gap d-mt">
          <span className="d-tag d-tag-ok">Liquidada al propietario · una sola vez</span>
          <button className="d-btn d-bb" onClick={back}>Volver a mi resumen</button>
        </div>
      )}
    </div>
  );
}

// ── 9A · Vuelve el 90 % ─────────────────────────────────────────────────────
function Vuelve({ set, back }: { set: (d: Partial<Demo>) => void; back: () => void }) {
  const [run, setRun] = useState(1);
  const v = useCountUp(2025, run);
  return (
    <div className="d-final" onClick={() => setRun((r) => r + 1)}>
      <Confetti run={run} />
      <span className="d-gira" style={{ color: "var(--d-arena)" }}><Key size={70} /></span>
      <p className="d-final-k">Cumpliste. Volvió a tu billetera</p>
      <b className="d-m d-m-xl">{usd(v)}</b>
      <p>el 90 % de los 2.250 que pusiste</p>
      <div className="d-flex d-gap d-center">
        <button className="d-btn d-ba" onClick={(e) => { e.stopPropagation(); back(); }}>Volver a mi garantía</button>
      </div>
    </div>
  );
}

// ── 10A · Inmobiliaria ──────────────────────────────────────────────────────
const CARTERA = [
  { c: "imp", d: "Belgrano 1820, 2.º A", s: "2 impagos seguidos · liquidación posible", t: "Atender" },
  { c: "rev", d: "Av. Rivadavia 640, 7.º C", s: "1 mes sin acreditar · no habilita cobro", t: "Avisado" },
  { c: "pen", d: "Gorriti 4410, PB", s: "Falta que acepte el propietario", t: "Pendiente" },
  { c: "ok", d: "Depto 4.º B", s: "Al día · 5 de 12 meses", t: "Al día" },
  { c: "ok", d: "Humboldt 1550, 3.º", s: "Al día · 9 de 12 meses", t: "Al día" },
];
// Cartera de ejemplo de la inmobiliaria (alquiler en tUSD, garantía guardada, mes del contrato).
const SITUACION = [
  { c: "imp", cod: "GAR-0388", own: "Raúl V.", ini: "01/11/2026", pl: 24, d: "Belgrano 1820, 2.º A", inq: "Martín R.", alq: 680, gar: 1836, mes: 7, est: "2 impagos seguidos", t: "Atender" },
  { c: "rev", cod: "GAR-0397", own: "Clara N.", ini: "01/02/2027", pl: 36, d: "Av. Rivadavia 640, 7.º C", inq: "Sofía L.", alq: 920, gar: 2484, mes: 4, est: "1 mes sin acreditar", t: "Avisado" },
  { c: "pen", cod: "GAR-0421", own: "Hugo F.", ini: "—", pl: 24, d: "Gorriti 4410, PB", inq: "Diego P.", alq: 600, gar: 0, mes: 0, est: "Falta que acepte el propietario", t: "Pendiente" },
  { c: "ok", cod: "GAR-0412", own: "Jorge", ini: "01/12/2026", pl: 12, d: "Depto 4.º B", inq: "Lucía", alq: 750, gar: 2025, mes: 6, est: "Al día", t: "Al día" },
  { c: "ok", cod: "GAR-0365", own: "Pablo D.", ini: "01/08/2026", pl: 12, d: "Humboldt 1550, 3.º", inq: "Ana M.", alq: 1100, gar: 2970, mes: 9, est: "Al día", t: "Al día" },
] as const;
const HONORARIO = 0.05; // hipótesis: 5 % del alquiler por administrar
// Valores del mes anterior (abril), de ejemplo, para mostrar la diferencia.
const ABRIL = { activos: 3, garantias: 6345, alquileres: 3130, honor: 156.5 };
function Delta({ now, prev, money = true }: { now: number; prev: number; money?: boolean }) {
  const d = now - prev;
  if (Math.abs(d) < 0.5) return <span className="d-delta igual">= sin cambios vs. abril</span>;
  const sube = d > 0;
  const n = money ? `${usd(Math.abs(d))} tUSD` : String(Math.abs(d));
  return (
    <span className={`d-delta ${sube ? "sube" : "baja"}`}>
      <i aria-hidden="true">{sube ? "▲" : "▼"}</i>
      <span className="d-sr">{sube ? "Subió" : "Bajó"}</span> {sube ? "+" : "−"}{n} vs. abril
    </span>
  );
}

function Situacion() {
  const [informado, setInformado] = useState<Record<string, boolean>>({});
  const [segui, setSegui] = useState<Record<string, boolean>>({ "Belgrano 1820, 2.º A": true });
  const [aviso, setAviso] = useState("");
  const [pideInf, setPideInf] = useState<(typeof SITUACION)[number] | null>(null);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(""), 3200);
    return () => clearTimeout(t);
  }, [aviso]);
  const activos = SITUACION.filter((r) => r.mes > 0);
  const garantias = activos.reduce((a, r) => a + r.gar, 0);
  const alquileres = activos.reduce((a, r) => a + r.alq, 0);
  const honor = alquileres * HONORARIO;
  const atender = SITUACION.filter((r) => r.c === "imp" || r.c === "rev").length;
  return (
    <div className="d-pad">
      <div className="d-flex d-between">
        <div className="d-flex d-gap">
          <img className="d-av" src={PHOTO.inmo} alt="" />
          <div>
            <h1 className="d-h d-h-sm">Estado de situación</h1>
            <p className="d-n">Mayo 2027 · {SITUACION.length} contratos · datos de ejemplo</p>
          </div>
        </div>
      </div>
      <div className="d-pago-res d-sit-res">
        <div><span>Contratos activos</span><b>{activos.length} de {SITUACION.length}</b><Delta now={activos.length} prev={ABRIL.activos} money={false} /><small>{atender} para atender</small></div>
        <div><span>Garantías guardadas</span><b>{usd(garantias)} tUSD</b><Delta now={garantias} prev={ABRIL.garantias} /><small>en Cardano · no las podés mover</small></div>
        <div><span>Alquileres del mes</span><b>{usd(alquileres)} tUSD</b><Delta now={alquileres} prev={ABRIL.alquileres} /><small>de los contratos activos</small></div>
        <div><span>Tus honorarios del mes</span><b>{usd(honor)} tUSD</b><Delta now={honor} prev={ABRIL.honor} /><small>hipótesis: 5 % del alquiler</small></div>
      </div>
      <div className="d-sit-tabla" role="table" aria-label="Contratos de la cartera">
        <div className="d-sit-fila d-sit-cab" role="row">
          <span role="columnheader">Contrato</span>
          <span role="columnheader">Alquiler</span>
          <span role="columnheader">Garantía</span>
          <span role="columnheader">Avance</span>
          <span role="columnheader">Honorarios</span>
          <span role="columnheader">Estado</span>
          <span role="columnheader"><span className="d-sr">Acciones</span></span>
        </div>
        {SITUACION.map((r) => (
          <div key={r.d} className={`d-sit-fila ${segui[r.d] ? "segui" : ""}`} role="row">
            <span role="cell" className="d-sit-dir">
              <i className={`d-dot d-dot-${r.c}`} />
              <span><b>{r.d}</b><small>{r.inq} · {r.est}</small></span>
            </span>
            <span role="cell">{usd(r.alq)}</span>
            <span role="cell">{r.gar ? usd(r.gar) : "—"}</span>
            <span role="cell">{r.mes ? `${r.mes} de ${r.pl}` : "—"}</span>
            <span role="cell">{r.mes ? usd(r.alq * HONORARIO) : "—"}</span>
            <span role="cell"><span className={`d-tag d-tag-${r.c}`}>{r.t}</span></span>
            <span role="cell" className="d-sit-acc">
              <button
                className="d-btn d-bb d-chico"
                onClick={() => setPideInf(r)}
              >
                {informado[r.d] ? "Informado ✓" : "Informar"}
              </button>
              <button
                className={`d-btn d-chico ${segui[r.d] ? "d-bt" : "d-bb"}`}
                aria-pressed={!!segui[r.d]}
                onClick={() => setSegui({ ...segui, [r.d]: !segui[r.d] })}
              >
                {segui[r.d] ? "En seguimiento" : "Seguimiento"}
              </button>
            </span>
          </div>
        ))}
      </div>
      <p className="d-n d-mt">La inmobiliaria ve el estado y avisa a las partes. Nunca puede mover fondos. Direcciones y montos de ejemplo.</p>
      {aviso && <div className="d-toast" role="status">{aviso}</div>}
      {pideInf && (
        <Confirmar
          title={`¿Enviar el informe de ${pideInf.d}?`}
          text={<>Le llega a {pideInf.inq} y a {pideInf.own} el estado del contrato: {pideInf.est.toLowerCase()}. Maqueta: no se envía nada real.</>}
          ok="Sí, enviar"
          onOk={() => {
            setInformado({ ...informado, [pideInf.d]: true });
            setAviso(`Informe de ${pideInf.d} enviado a ${pideInf.inq} y ${pideInf.own}.`);
            setPideInf(null);
          }}
          onCancel={() => setPideInf(null)}
        />
      )}
    </div>
  );
}

// ── Administración general: ve todas las inmobiliarias, contratos y reclamos ──
const INMOS = [
  { n: "Inmobiliaria Sur", ciudad: "CABA", contratos: 5, fondos: 9315, impagos: 1, reclamos: 1, alta: "03/2026" },
  { n: "Estudio Norte", ciudad: "Rosario", contratos: 8, fondos: 15840, impagos: 0, reclamos: 0, alta: "05/2026" },
  { n: "Propiedades Centro", ciudad: "Córdoba", contratos: 3, fondos: 4590, impagos: 1, reclamos: 1, alta: "08/2026" },
  { n: "Rentas del Valle", ciudad: "Viedma", contratos: 2, fondos: 2700, impagos: 0, reclamos: 0, alta: "10/2026" },
];
const TODOS = [
  ...SITUACION.map((r) => ({ ...r, inmo: "Inmobiliaria Sur" })),
  { c: "ok", cod: "GAR-0402", own: "Elena S.", d: "Bv. Oroño 1200, 5.º", inq: "Tomás G.", alq: 820, gar: 2214, mes: 3, pl: 24, t: "Al día", inmo: "Estudio Norte" },
  { c: "ok", cod: "GAR-0409", own: "Marcos B.", d: "Pellegrini 455, 2.º", inq: "Julia K.", alq: 700, gar: 1890, mes: 8, pl: 12, t: "Al día", inmo: "Estudio Norte" },
  { c: "imp", cod: "GAR-0377", own: "Inés T.", d: "Colón 980, 1.º", inq: "Ramiro P.", alq: 560, gar: 1512, mes: 10, pl: 24, t: "Atender", inmo: "Propiedades Centro" },
  { c: "ok", cod: "GAR-0418", own: "Luis A.", d: "Buenos Aires 77", inq: "Paula V.", alq: 500, gar: 1350, mes: 1, pl: 24, t: "Al día", inmo: "Rentas del Valle" },
];
const RECLAMOS = [
  { id: "R-031", cod: "GAR-0397", inmo: "Inmobiliaria Sur", de: "Sofía L.", motivo: "Dice que pagó abril y no figura acreditado.", dias: 1, est: "Abierto" },
  { id: "R-028", cod: "GAR-0377", inmo: "Propiedades Centro", de: "Inés T.", motivo: "Pide liquidar la garantía por dos meses impagos.", dias: 4, est: "Abierto" },
  { id: "R-019", cod: "GAR-0365", inmo: "Inmobiliaria Sur", de: "Ana M.", motivo: "Pago en pesos acreditado con otra cotización.", dias: 18, est: "Resuelto" },
];
// Ganancia de la plataforma (hipótesis): 4 % de cada garantía, cobrado una vez al firmar.
// «gar» es lo guardado (el 90 %), así que la garantía completa es gar / 0,9.
const PLATAFORMA = 0.04;
const comision = (gar: number) => (gar / 0.9) * PLATAFORMA;
const ABRIL_ADMIN = { enCurso: 7, usuarios: 14, ganancia: 0 };
function AdminCab({ titulo, sub }: { titulo: string; sub: string }) {
  return (
    <div>
      <h1 className="d-h d-h-sm">{titulo}</h1>
      <p className="d-n">{sub}</p>
    </div>
  );
}
function AdminGeneral() {
  const [filtro, setFiltro] = useState("Todas");
  const lista = TODOS.filter((r) => filtro === "Todas" || r.inmo === filtro);
  const fondos = INMOS.reduce((a, b) => a + b.fondos, 0);
  const enCurso = TODOS.filter((r) => r.mes > 0);
  const pendientes = TODOS.length - enCurso.length;
  const inquilinos = new Set(enCurso.map((r) => r.inq)).size;
  const duenos = new Set(enCurso.map((r) => r.own)).size;
  const usuarios = inquilinos + duenos;
  const nuevos = enCurso.filter((r) => r.mes === 1);
  const gananciaMes = nuevos.reduce((a, r) => a + comision(r.gar), 0);
  const gananciaTotal = enCurso.reduce((a, r) => a + comision(r.gar), 0);
  const porUsuario = usuarios ? gananciaTotal / usuarios : 0;
  return (
    <div className="d-pad">
      <AdminCab titulo="Vista general" sub="Mayo 2027 · todas las inmobiliarias · datos de ejemplo" />
      <div className="d-pago-res d-sit-res">
        <div><span>Contratos totales</span><b>{TODOS.length}</b><small>en {INMOS.length} inmobiliarias</small></div>
        <div><span>Fondos en garantía</span><b>{usd(fondos)} tUSD</b><small>en Cardano · nadie los puede mover</small></div>
        <div><span>Impagos abiertos</span><b>{TODOS.filter((r) => r.c === "imp").length}</b><small>2 meses seguidos</small></div>
        <div><span>Reclamos abiertos</span><b>{RECLAMOS.filter((r) => r.est === "Abierto").length}</b><small>Verificadores: 3 activos</small></div>
      </div>
      <h2 className="d-admin-sub">Ganancias de la plataforma</h2>
      <p className="d-n d-admin-nota">Hipótesis: la plataforma cobra el 4 % de cada garantía, una sola vez, al firmar.</p>
      <div className="d-pago-res d-sit-res d-admin-kpi">
        <div><span>Contratos en curso</span><b>{enCurso.length}</b><Delta now={enCurso.length} prev={ABRIL_ADMIN.enCurso} money={false} /><small>{`${pendientes} sin firmar todavía`}</small></div>
        <div><span>Usuarios activos del mes</span><b>{usuarios}</b><Delta now={usuarios} prev={ABRIL_ADMIN.usuarios} money={false} /><small>{`${inquilinos} inquilinos · ${duenos} propietarios`}</small></div>
        <div><span>Ganancia del mes</span><b>{usd(gananciaMes)} tUSD</b><Delta now={gananciaMes} prev={ABRIL_ADMIN.ganancia} /><small>{`${nuevos.length} ${nuevos.length === 1 ? "garantía nueva" : "garantías nuevas"} en mayo`}</small></div>
        <div><span>Ganancia acumulada</span><b>{usd(gananciaTotal)} tUSD</b><small>{`${usd(porUsuario)} tUSD por usuario activo`}</small></div>
      </div>
      <div className="d-flex d-gap d-admin-filtro">
        <span className="d-n">Inmobiliaria</span>
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label="Filtrar por inmobiliaria">
          <option>Todas</option>
          {INMOS.map((i) => <option key={i.n}>{i.n}</option>)}
        </select>
      </div>
      <div className="d-sit-tabla d-admin-tabla" role="table" aria-label="Todos los contratos">
        <div className="d-sit-fila d-sit-cab" role="row">
          <span role="columnheader">Contrato</span><span role="columnheader">Inmobiliaria</span><span role="columnheader">Alquiler</span>
          <span role="columnheader">Garantía</span><span role="columnheader">Avance</span><span role="columnheader">Estado</span>
        </div>
        {lista.map((r) => (
          <div key={r.cod} className="d-sit-fila" role="row">
            <span role="cell" className="d-sit-dir"><i className={`d-dot d-dot-${r.c}`} /><span><b>{r.d}</b><small>{r.cod} · {r.inq} y {r.own}</small></span></span>
            <span role="cell">{r.inmo}</span>
            <span role="cell">{usd(r.alq)}</span>
            <span role="cell">{r.gar ? usd(r.gar) : "—"}</span>
            <span role="cell">{r.mes ? `${r.mes} de ${r.pl}` : "—"}</span>
            <span role="cell"><span className={`d-tag d-tag-${r.c}`}>{r.t}</span></span>
          </div>
        ))}
      </div>
    </div>
  );
}
function AdminInmos() {
  const [pausa, setPausa] = useState<Record<string, boolean>>({});
  const [pide, setPide] = useState<string | null>(null);
  return (
    <div className="d-pad">
      <AdminCab titulo="Inmobiliarias" sub="Altas, cartera y estado de cada una · datos de ejemplo" />
      <div className="d-sit-tabla d-admin-inmos" role="table" aria-label="Inmobiliarias">
        <div className="d-sit-fila d-sit-cab" role="row">
          <span role="columnheader">Inmobiliaria</span><span role="columnheader">Contratos</span><span role="columnheader">Fondos</span>
          <span role="columnheader">Impagos</span><span role="columnheader">Reclamos</span><span role="columnheader">Estado</span><span role="columnheader"><span className="d-sr">Acciones</span></span>
        </div>
        {INMOS.map((i) => {
          const p = pausa[i.n];
          return (
            <div key={i.n} className="d-sit-fila" role="row">
              <span role="cell" className="d-sit-dir"><span><b>{i.n}</b><small>{i.ciudad} · desde {i.alta}</small></span></span>
              <span role="cell">{i.contratos}</span>
              <span role="cell">{usd(i.fondos)}</span>
              <span role="cell">{i.impagos}</span>
              <span role="cell">{i.reclamos}</span>
              <span role="cell"><span className={`d-tag ${p ? "d-tag-pen" : "d-tag-ok"}`}>{p ? "Pausada" : "Activa"}</span></span>
              <span role="cell" className="d-sit-acc"><button className="d-btn d-bb d-chico" onClick={() => setPide(i.n)}>{p ? "Reanudar" : "Pausar"}</button></span>
            </div>
          );
        })}
      </div>
      <p className="d-n">Pausar impide armar propuestas nuevas. Los contratos vigentes y su plata siguen sus reglas en Cardano.</p>
      {pide && (
        <Confirmar
          title={pausa[pide] ? `¿Reanudar ${pide}?` : `¿Pausar ${pide}?`}
          text={pausa[pide] ? "Vuelve a poder armar propuestas nuevas." : "No va a poder armar propuestas nuevas. Los contratos vigentes no cambian y nadie puede mover la plata guardada."}
          ok={pausa[pide] ? "Sí, reanudar" : "Sí, pausar"}
          onOk={() => { setPausa({ ...pausa, [pide]: !pausa[pide] }); setPide(null); }}
          onCancel={() => setPide(null)}
        />
      )}
    </div>
  );
}
function AdminReclamos() {
  const [est, setEst] = useState<Record<string, string>>(Object.fromEntries(RECLAMOS.map((r) => [r.id, r.est])));
  const [pide, setPide] = useState<(typeof RECLAMOS)[number] | null>(null);
  return (
    <div className="d-pad">
      <AdminCab titulo="Reclamos" sub="Disputas abiertas por inquilinos o propietarios · datos de ejemplo" />
      <div className="d-cart">
        {RECLAMOS.map((r) => {
          const abierto = est[r.id] === "Abierto";
          return (
            <div key={r.id} className="d-cart-item d-recl">
              <div className="d-cart-cab" style={{ cursor: "default" }}>
                <span className={`d-tag ${abierto ? "d-tag-imp" : "d-tag-ok"}`}>{abierto ? "Abierto" : "Resuelto"}</span>
                <span className="d-cart-tit"><b>{r.motivo}</b><small>{`${r.id} · ${r.cod} · ${r.inmo} · lo abrió ${r.de} · hace ${r.dias} ${r.dias === 1 ? "día" : "días"}`}</small></span>
                {abierto && <button className="d-btn d-bb d-chico" onClick={() => setPide(r)}>Resolver</button>}
              </div>
            </div>
          );
        })}
      </div>
      <p className="d-n">Mientras un reclamo está abierto, la garantía de ese contrato no se libera.</p>
      {pide && (
        <Confirmar
          title={`¿Marcar ${pide.id} como resuelto?`}
          text={<>Se avisa a las partes de {pide.cod} y la garantía vuelve a seguir sus reglas normales.</>}
          ok="Sí, resolver"
          onOk={() => { setEst({ ...est, [pide.id]: "Resuelto" }); setPide(null); }}
          onCancel={() => setPide(null)}
        />
      )}
    </div>
  );
}

function ReglasCartera() {
  const [open, setOpen] = useState<string | null>(SITUACION[0].d);
  const nota: Record<string, string> = {
    imp: "Hay dos meses seguidos sin pagar: si 2 de 3 verificadores los acreditan y no hay disputa, el propietario puede cobrar el saldo guardado, una sola vez.",
    rev: "Hay un mes sin acreditar. Solo no alcanza para cobrar: si el próximo se paga, vuelve a estar al día.",
    pen: "La propuesta espera la firma del propietario. Hasta que firmen las dos partes, no hay depósito ni reglas activas.",
    ok: "Al día. Si se cumple hasta el final, el saldo vuelve a quien alquila.",
  };
  return (
    <div className="d-pad">
      <div className="d-flex d-gap">
        <img className="d-av" src={PHOTO.inmo} alt="" />
        <div>
          <h1 className="d-h d-h-sm">Reglas de cada contrato</h1>
          <p className="d-n">Tocá un contrato para ver su acuerdo y sus reglas · datos de ejemplo</p>
        </div>
      </div>
      <div className="d-cart">
        {SITUACION.map((r) => {
          const on = open === r.d;
          const reglas = [
            `Garantía de 3 meses: ${usd(r.alq * 3)} depositados, ${r.gar ? usd(r.gar) : usd(r.alq * 2.7)} guardados (cubre 2,7 meses).`,
            `Si se cumple el contrato, el saldo vuelve a ${r.inq} al terminar.`,
            `${r.own} cobra solo si faltan dos meses seguidos de alquiler, acreditados por 2 de 3 verificadores.`,
            "Un solo mes sin pagar no alcanza. Cada pago cubre primero el mes más viejo.",
            "Se cobra una sola vez y entero. Con una disputa abierta, la plata no se libera.",
            "Inmobiliaria Sur no puede mover la plata por fuera de estas reglas.",
          ];
          return (
            <div key={r.d} className={`d-cart-item ${on ? "on" : ""}`}>
              <button className="d-cart-cab" aria-expanded={on} onClick={() => setOpen(on ? null : r.d)}>
                <i className={`d-dot d-dot-${r.c}`} />
                <span className="d-cart-tit"><b>{r.d}</b><small>{r.cod} · {r.inq} y {r.own}</small></span>
                <span className={`d-tag d-tag-${r.c}`}>{r.t}</span>
                <span className="d-cart-fl" aria-hidden="true">{on ? "–" : "+"}</span>
              </button>
              {on && (
                <div className="d-cart-cuerpo">
                  <p className={`d-cart-nota d-cart-nota-${r.c}`}>{nota[r.c]}</p>
                  <div className="d-acuerdo">
                    <div><span>Inicio</span><b>{r.ini}</b></div>
                    <div><span>Plazo</span><b>{r.pl} meses</b></div>
                    <div><span>Inquilino/a</span><b>{r.inq}</b></div>
                    <div><span>Propietario/a</span><b>{r.own}</b></div>
                    <div><span>Alquiler</span><b>{usd(r.alq)} tUSD</b></div>
                    <div><span>Avance</span><b>{r.mes ? `mes ${r.mes} de ${r.pl}` : "sin empezar"}</b></div>
                    <div className="d-ancho2"><span>Estado</span><b>{r.est}</b></div>
                  </div>
                  <ol className="d-reglas">
                    {reglas.map((x) => <li key={x}>{x}</li>)}
                  </ol>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Inmo() {
  return (
    <div className="d-pad">
      <div className="d-flex d-between">
        <div className="d-flex d-gap">
          <img className="d-av" src={PHOTO.inmo} alt="" />
          <h1 className="d-h d-h-sm">Tus contratos</h1>
        </div>
        <button className="d-btn d-bt d-chico">Nueva propuesta</button>
      </div>
      {CARTERA.map((r) => (
        <div key={r.d} className="d-row d-sube">
          <span className="d-flex d-gap">
            <i className={`d-dot d-dot-${r.c}`} />
            <span><b>{r.d}</b><br /><span className="d-n">{r.s}</span></span>
          </span>
          <span className={`d-tag d-tag-${r.c}`}>{r.t}</span>
        </div>
      ))}
      <p className="d-n d-mt">La inmobiliaria arma propuestas y sigue sus contratos. Nunca puede mover fondos. Direcciones de ejemplo.</p>
    </div>
  );
}

// ── Flotante: el contrato mes a mes (avanza solo, para la demo) ─────────────
function advance(months: MonthState[]): MonthState[] {
  const due = months.indexOf("pen");
  if (due < 0) return months.map((m) => (m === "cad" ? "ent" : m));
  return months.map((m, k): MonthState => {
    if (m === "cad") return "ent";
    if (k === due) return "cad";
    if (k === due + 1 && m === "fut") return "pen";
    return m;
  });
}
function Reloj({ demo, set, onEnd }: { demo: Demo; set: (d: Partial<Demo>) => void; onEnd: () => void }) {
  const [play, setPlay] = useState(false);
  const [min, setMin] = useState(true);
  const imp = demo.months.includes("imp");
  const done = demo.months.every((m) => m === "ent");
  const now = Math.max(0, demo.months.findIndex((m) => m === "pen" || m === "fut" || m === "imp"));
  const mes = done ? 12 : now + 1;
  // Salta el contrato al mes t (0–11) o al final (12): lo anterior queda pagado.
  const jump = (t: number) => {
    setPlay(false);
    set({
      closed: "",
      months: demo.months.map((_, k): MonthState => (t >= 12 || k < t - 1 ? "ent" : k === t - 1 ? "cad" : k === t ? "pen" : "fut")),
    });
  };
  const STATE_TXT: Record<MonthState, string> = { ent: "pagado", cad: "pagado, en camino", pen: "vence ahora", fut: "por venir", imp: "impago" };
  useEffect(() => {
    if (!play) return;
    if (done || imp) { setPlay(false); return; }
    const t = setTimeout(() => set({ months: advance(demo.months) }), 750);
    return () => clearTimeout(t);
  }, [play, done, imp, demo.months, set]);
  const titulo = done ? "Contrato cumplido" : `Mes ${mes} de 12 · ${MONTHS_LONG[Math.min(11, now)]}`;
  const puedePlay = !done && !imp;
  const playBtn = (
    <button
      className={`d-play ${play ? "on" : ""}`}
      onClick={() => setPlay((x) => !x)}
      disabled={!puedePlay}
      aria-label={play ? "Pausar" : "Avanzar los meses"}
      title={play ? "Pausar" : "Avanzar los meses"}
    >
      {play ? (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2.5" y="2" width="3.2" height="10" rx="1" fill="currentColor" /><rect x="8.3" y="2" width="3.2" height="10" rx="1" fill="currentColor" /></svg>
      ) : (
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M4 2.2v9.6a.8.8 0 0 0 1.2.7l7.6-4.8a.8.8 0 0 0 0-1.4L5.2 1.5A.8.8 0 0 0 4 2.2z" fill="currentColor" /></svg>
      )}
    </button>
  );
  if (min)
    return (
      <div className="d-reloj d-reloj-min" role="region" aria-label="Contrato mes a mes">
        {playBtn}
        <span>{titulo}</span>
        <button className="d-reloj-x" onClick={() => setMin(false)} aria-label="Mostrar el contrato mes a mes" title="Mostrar los meses">+</button>
      </div>
    );
  return (
    <div className="d-reloj" role="region" aria-label="Contrato mes a mes">
      <div className="d-flex d-between d-reloj-cab">
        {playBtn}
        <b>{titulo}</b>
        <button className="d-reloj-x" onClick={() => setMin(true)} aria-label="Achicar">–</button>
      </div>
      <div className="d-reloj-nav">
        <button className="d-reloj-paso" onClick={() => jump(Math.max(0, mes - 2))} disabled={mes <= 1} aria-label="Mes anterior">◀</button>
        <div className="d-reloj-meses" role="group" aria-label="Ir a un mes del contrato">
          {demo.months.map((m, k) => (
            <button
              key={k}
              className={`e-${m} ${k === now && !done ? "hoy" : ""}`}
              onClick={() => jump(k)}
              aria-label={`${MONTHS_LONG[k]}: ${STATE_TXT[m]}`}
              aria-current={k === now && !done ? "date" : undefined}
            >
              <span className="d-reloj-tip">{MONTHS[k]} · {STATE_TXT[m]}</span>
            </button>
          ))}
        </div>
        <button className="d-reloj-paso" onClick={() => jump(Math.min(12, mes))} disabled={done} aria-label="Mes siguiente">▶</button>
      </div>
      <div className="d-reloj-et"><span>01/12/2026</span><span>primer año</span></div>
      {done ? (
        <button className="d-btn d-bt d-wide" onClick={onEnd}>Ver el cierre</button>
      ) : imp ? (
        <button className="d-btn d-bb d-wide" onClick={() => jump(now)}>Hay un impago · ponerse al día</button>
      ) : null}
    </div>
  );
}

// ── Guided demo shell ───────────────────────────────────────────────────────
// Pasos numerados solo al inicio (según el rol). Después, un tablero con pestañas por rol.
type ViewRole = Exclude<Role, ""> | "admin";
type Tab = { id: ScreenId; label: string };
const ONBOARD: Record<ViewRole, Tab[]> = {
  inquilino: [
    { id: "entrar", label: "Entrar" },
    { id: "simular", label: "Simular" },
    { id: "aceptar", label: "Aceptar" },
    { id: "financiar", label: "Resumen" },
  ],
  propietario: [
    { id: "entrar", label: "Entrar" },
    { id: "aceptar", label: "Aceptar" },
  ],
  inmobiliaria: [
    { id: "entrar", label: "Entrar" },
    { id: "simular", label: "Armar propuesta" },
    { id: "aceptar", label: "Enviar" },
  ],
  admin: [{ id: "entrar", label: "Entrar" }],
};
const DASH: Record<ViewRole, Tab[]> = {
  inquilino: [
    { id: "tablero", label: "Mi garantía" },
    { id: "pagos", label: "Pagos" },
    { id: "impago", label: "Reglas" },
  ],
  propietario: [
    { id: "tablero", label: "Resumen" },
    { id: "pagos", label: "Pagos" },
    { id: "impago", label: "Reglas" },
  ],
  inmobiliaria: [
    { id: "inmo", label: "Contratos" },
    { id: "situacion", label: "Estado de situación" },
    { id: "cartera", label: "Reglas" },
  ],
  admin: [
    { id: "admin", label: "Vista general" },
    { id: "admin-inmos", label: "Inmobiliarias" },
    { id: "admin-reclamos", label: "Reclamos" },
  ],
};
const ROLE_LABEL: Record<ViewRole, string> = { inquilino: "Inquilino/a", propietario: "Propietario/a", inmobiliaria: "Inmobiliaria", admin: "Administración" };
const isOnboard = (id: ScreenId) => id === "entrar" || id === "simular" || id === "aceptar" || id === "financiar";
function roleForScreen(id: ScreenId, fallback: ViewRole): ViewRole {
  if (DASH[fallback].some((t) => t.id === id)) return fallback;
  if (id === "inmo" || id === "situacion" || id === "cartera") return "inmobiliaria";
  if (id === "admin" || id === "admin-inmos" || id === "admin-reclamos") return "admin";
  if (id === "liquidar") return "propietario";
  return "inquilino";
}

class DemoGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <div className="d-frame">
        <div className="d-pad d-center">
          <h1 className="d-h d-h-sm">Algo se trabó en la demo</h1>
          <p className="d-s">Los datos de ejemplo quedaron en un estado raro. Reiniciala y sigue desde el principio.</p>
          <button
            className="d-btn d-bt"
            onClick={() => {
              localStorage.removeItem(KEY);
              window.location.hash = "#entrar";
              window.location.reload();
            }}
          >
            Reiniciar la demo
          </button>
        </div>
      </div>
    );
  }
}

export function GuidedDemo(props: Parameters<typeof GuidedDemoInner>[0]) {
  return (
    <DemoGuard>
      <GuidedDemoInner {...props} />
    </DemoGuard>
  );
}

function GuidedDemoInner({
  screen,
  setScreen,
  goChain,
  canSignReal,
  barraExtra,
}: {
  screen: ScreenId;
  setScreen: (s: ScreenId) => void;
  connected: ConnectedWallet | null;
  onConnect: (w: ConnectedWallet) => void;
  goChain: () => void;
  canSignReal: boolean;
  /** Va en la barra, al lado de la marca (el selector Demo / En la cadena). */
  barraExtra?: ReactNode;
}) {
  const [demo, setDemo] = useState<Demo>(loadDemo);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(demo));
  }, [demo]);
  const set = useMemo(() => (d: Partial<Demo>) => setDemo((x) => ({ ...x, ...d })), []);
  const people = peopleOf(demo);
  const onboarding = isOnboard(screen);

  // Rol del recorrido inicial: el elegido; si se llega desde la landing a «Aceptar», el del dueño.
  const startRole: ViewRole = demo.role || (screen === "aceptar" ? "propietario" : "inquilino");
  const steps = ONBOARD[startRole];
  const stepIdx = steps.findIndex((t) => t.id === screen);
  // Sin sesión, los pasos posteriores a «Entrar» (por ejemplo, «Aceptar» desde la landing) piden ingresar antes.
  const pideIngreso = onboarding && screen !== "entrar" && !demo.role;
  const rolIngreso = startRole === "propietario" ? "propietario" : "inquilino";

  // Rol que mira el tablero: el elegido, o el que corresponde a la pestaña pedida.
  const [view, setView] = useState<ViewRole>(() => roleForScreen(screen, demo.role || "inquilino"));
  useEffect(() => {
    if (!onboarding) setView((v) => roleForScreen(screen, v));
  }, [screen, onboarding]);
  useEffect(() => {
    if (demo.role) setView(demo.role);
  }, [demo.role]);
  const tabs = DASH[view];
  // Si se entra directo al tablero (por ejemplo, desde la landing), la garantía ya está firmada y depositada.
  useEffect(() => {
    if (!onboarding && (!demo.accepted || !demo.funded)) set({ accepted: true, funded: true });
  }, [onboarding, demo.accepted, demo.funded, set]);

  const goDash = (r: ViewRole) => {
    setView(r);
    setScreen(DASH[r][0].id);
  };
  const next = () => {
    if (onboarding) {
      const r: ViewRole = demo.role || startRole;
      const seq = ONBOARD[r];
      const i = seq.findIndex((t) => t.id === screen);
      if (i >= 0 && i < seq.length - 1) setScreen(seq[i + 1].id);
      else goDash(r);
      return;
    }
    if (screen === "impago") {
      setView("propietario");
      setScreen("liquidar");
      return;
    }
    if (screen === "liquidar") {
      setView("inquilino");
      setScreen("vuelve");
      return;
    }
    const i = tabs.findIndex((t) => t.id === screen);
    if (i >= 0 && i < tabs.length - 1) setScreen(tabs[i + 1].id);
  };
  const prev = () => {
    if (stepIdx > 0) setScreen(steps[stepIdx - 1].id);
  };
  const [askReset, setAskReset] = useState(false);
  const reset = () => {
    localStorage.removeItem(KEY);
    setAskReset(false);
    setDemo(START);
    setView("inquilino");
    setScreen("entrar");
  };

  const personOf = (r: ViewRole) => (r === "inquilino" ? people.tenant : r === "propietario" ? people.owner : r === "admin" ? "Administrador" : people.agency);
  const who = screen === "entrar" ? "Bienvenida" : onboarding ? personOf(startRole) : personOf(view);

  return (
    <PeopleCtx.Provider value={people}>
    <BackCtx.Provider value={onboarding && stepIdx > 0 ? prev : null}>
      <div className="d-frame" key={screen}>
        <div className="d-barra">
          <a className="d-home" href="/" title="Inicio"><b><Key size={20} /> Garantía <small>en Cardano</small></b></a>
          {barraExtra}
          {demo.funded && (onboarding ? startRole : view) === "inquilino" && (
            <span className="d-ahorro" title="Lo que tenés guardado y vuelve a vos al terminar el contrato">
              Mi ahorro · <b>USD 2.025</b>
            </span>
          )}
          {!onboarding && demo.funded && view !== "inmobiliaria" && (() => {
            const imp = demo.months.filter((m) => m === "imp").length;
            const due = demo.months.indexOf("pen");
            if (!imp && due < 0) return null;
            const owner = view === "propietario";
            // Maqueta: «hoy» es el día 4 del mes y el alquiler vence el 10.
            const dias = 6;
            const txt = imp ? (
              <>Deuda · <b>{usd(imp * RENT)} tUSD</b></>
            ) : (
              <>{owner ? "Próximo cobro" : "Próximo pago"} · {MONTHS_LONG[due]} · <b>{`vence en ${dias} días`}</b></>
            );
            const cls = `d-aviso ${imp ? "mal" : dias <= 3 ? "pronto" : ""}`;
            // En Pagos ya estás ahí: el aviso es solo informativo.
            return screen === "pagos" ? (
              <span className={`${cls} quieto`}>{txt}</span>
            ) : (
              <button className={cls} onClick={() => setScreen("pagos")} title={owner ? "Ver los pagos" : "Ir a pagar"}>
                {txt}
              </button>
            );
          })()}
          <span className="d-r">Red de prueba · datos de ejemplo</span>
          <Idioma />
          {demo.role && <Campana demo={demo} rol={onboarding ? startRole : view} go={(x) => { setView(roleForScreen(x, view)); setScreen(x); }} />}
          <Usuario
            demo={demo}
            set={set}
            rol={demo.role ? (onboarding ? startRole : view) : null}
            nombre={demo.role ? (onboarding ? personOf(startRole) : personOf(view)) : ""}
            onIngresar={(w) => {
              if (pideIngreso) { set({ role: rolIngreso, name: EXAMPLE[rolIngreso], wallet: w }); return; }
              set({ role: "inquilino", name: "Lucía", wallet: w, accepted: true, funded: true, ownerOk: true });
              setView("inquilino");
              setScreen("tablero");
            }}
            onSalir={reset}
          />
        </div>
        {!onboarding && (
          <div className="d-panel">
            <nav className="d-tabs2" aria-label="Secciones">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  className={t.id === screen ? "on" : ""}
                  aria-current={t.id === screen ? "page" : undefined}
                  onClick={() => setScreen(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </nav>
            <div className="d-vercomo" role="group" aria-label="Ver como">
              <span>Ver como</span>
              <div className="d-seg">
                {(Object.keys(DASH) as ViewRole[]).map((r) => (
                  <button key={r} className={r === view ? "on" : ""} aria-pressed={r === view} onClick={() => goDash(r)}>
                    {ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
        <div className="d-scroll"><div className="d-scroll-in">
        {screen === "entrar" && <Entrar demo={demo} set={set} next={next} />}
        {pideIngreso && (
          <Ingreso
            rol={rolIngreso}
            onIngresar={(w) => set({ role: rolIngreso, name: EXAMPLE[rolIngreso], wallet: w })}
            otroRol={() => setScreen("entrar")}
          />
        )}
        {!pideIngreso && screen === "simular" && <Simular demo={demo} set={set} next={next} />}
        {!pideIngreso && screen === "aceptar" && <Aceptar demo={demo} set={set} next={next} />}
        {!pideIngreso && screen === "financiar" && (
          <Financiar demo={demo} set={set} next={next} goChain={goChain} canSignReal={canSignReal} />
        )}
        {screen === "tablero" && <Tablero demo={demo} next={next} view={view} />}
        {screen === "pagos" && <Pagos demo={demo} set={set} next={next} view={view} goEnd={() => { setView("inquilino"); setScreen("vuelve"); }} goMedio={() => window.dispatchEvent(new Event("garantia:medio"))} />}
        {screen === "medio" && <MedioPago demo={demo} set={set} view={view} />}
        {screen === "impago" && <Impago demo={demo} set={set} next={next} />}
        {screen === "liquidar" && <Liquidar demo={demo} set={set} next={next} back={() => { setView("propietario"); setScreen("tablero"); }} />}
        {screen === "vuelve" && <Vuelve set={set} back={() => setScreen("tablero")} />}
        {screen === "inmo" && <Inmo />}
        {screen === "situacion" && <Situacion />}
        {screen === "cartera" && <ReglasCartera />}
        {screen === "admin" && <AdminGeneral />}
        {screen === "admin-inmos" && <AdminInmos />}
        {screen === "admin-reclamos" && <AdminReclamos />}
        </div></div>
      </div>
      {!onboarding && view !== "inmobiliaria" && view !== "admin" && screen !== "vuelve" && screen !== "liquidar" && (
        <Reloj demo={demo} set={set} onEnd={() => { setView("inquilino"); setScreen("vuelve"); }} />
      )}
      {onboarding ? (
        <nav className="d-guion" aria-label="Pasos para empezar">
          <button className="d-btn d-bb d-chico" onClick={() => setAskReset(true)}>Reiniciar</button>
          <ol>
            {steps.map((t, k) => (
              <li key={t.id}>
                <button
                  className={t.id === screen ? "on" : ""}
                  aria-current={t.id === screen ? "step" : undefined}
                  disabled={k > 0 && !demo.role}
                  onClick={() => setScreen(t.id)}
                  title={t.label}
                >
                  {k + 1}
                  <span>{t.label}</span>
                </button>
              </li>
            ))}
          </ol>
          <span className="d-n">Paso {Math.max(1, stepIdx + 1)} de {steps.length}</span>
        </nav>
      ) : (
        <nav className="d-guion" aria-label="Demo">
          <span className="d-n">Tablero de {ROLE_LABEL[view].toLowerCase()} · datos de ejemplo</span>
          <button className="d-btn d-bb d-chico" onClick={() => setAskReset(true)}>Empezar de nuevo</button>
        </nav>
      )}
      {askReset && (
        <Confirmar
          title="¿Reiniciar la demo y borrar todo?"
          text="Se borran el rol, el nombre, la billetera conectada, los tildes, las firmas y los pagos simulados de este navegador. No se puede deshacer."
          ok="Sí, borrar todo"
          onOk={reset}
          onCancel={() => setAskReset(false)}
        />
      )}
    </BackCtx.Provider>
    </PeopleCtx.Provider>
  );
}
