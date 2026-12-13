// Avisos breves (toasts) y spinner para toda la app: cada conexión con la
// billetera o con la red avisa si salió bien o mal. `toast.ok/err/info` se
// puede llamar desde cualquier lado; <Toaster /> va montado una vez en App.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Kind = "ok" | "err" | "info";
type Toast = { id: number; kind: Kind; title: string; text?: string };

let next = 1;
let items: Toast[] = [];
const subs = new Set<(t: Toast[]) => void>();
const emit = () => subs.forEach((f) => f(items));

function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

function push(kind: Kind, title: string, text?: string) {
  const id = next++;
  items = [...items.slice(-2), { id, kind, title, text }];
  emit();
  setTimeout(() => dismiss(id), kind === "err" ? 7000 : 4000);
}

export const toast = {
  ok: (title: string, text?: string) => push("ok", title, text),
  err: (title: string, text?: string) => push("err", title, text),
  info: (title: string, text?: string) => push("info", title, text),
};

/** Mensaje legible de un error de billetera (CIP-30) o de red. */
export function errorText(e: unknown): string {
  const raw =
    e instanceof Error
      ? e.message
      : typeof e === "object" && e && "info" in e
        ? String((e as { info: unknown }).info)
        : String(e);
  const code = typeof e === "object" && e && "code" in e ? (e as { code: unknown }).code : null;
  if (code === -3 || code === 2 || /declin|reject|cancel|refus/i.test(raw))
    return "Cancelaste la solicitud en la billetera.";
  if (/failed to fetch|network|timeout|ECONN/i.test(raw))
    return "No hubo respuesta de la red. Revisá tu conexión y probá de nuevo.";
  return raw || "Error desconocido.";
}

export function Spinner({ label }: { label?: string }) {
  return <span className="t-spin" role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true} />;
}

const ICON: Record<Kind, string> = { ok: "✓", err: "!", info: "i" };

export function Toaster() {
  const [list, setList] = useState(items);
  useEffect(() => {
    subs.add(setList);
    return () => void subs.delete(setList);
  }, []);
  return createPortal(
    <div className="t-pila" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`t-toast t-${t.kind}`} role={t.kind === "err" ? "alert" : "status"}>
          <span className="t-ico" aria-hidden>{ICON[t.kind]}</span>
          <div className="t-txt">
            <b>{t.title}</b>
            {t.text && <span>{t.text}</span>}
          </div>
          <button className="t-x" aria-label="Cerrar aviso" onClick={() => dismiss(t.id)}>×</button>
        </div>
      ))}
    </div>,
    document.body,
  );
}
