# Frontend — Garantía contractual (demo, preprod)

React + TypeScript + MeshJS (Vite). Lives **inside** the off-chain component
(`off-chain/web/`) and reuses `GarantiaContract` from `off-chain/src/` directly
— same component, no cross-component import (AGENTS.md golden rules 4 & 5).

What it does (V6):

- **Cáscara guiada (variante C):** una sola columna, en lenguaje llano, una
  acción prominente por vez.
- **Conexión CIP-30** a una billetera del navegador (Eternl, Lace, …).
- **Selector de rol** para los seis roles de la demo (A, B, O1, O2, O3, árbitro)
  con direcciones y key hashes públicos de `preprod-role-pubinfo.json`.
- **Crear → aceptar → financiar:** fija los términos, registra la aceptación de
  A y B, y construye/firma/envía la tx de financiación real vía
  `GarantiaContract.fund`.
- **Detalle del acuerdo:** lee el estado on-chain (datum), principal, partes y
  plazos. La cronología verificable (variante A embebida) llega en V7.

Rotula la red (**Preprod**) y que la rampa fiat está **simulada**. Sin backend
ni base de datos (los acuerdos se guardan en `localStorage`, con exportar/
importar JSON).

## Correr

Desde la raíz del repo:

```bash
just frontend          # = just -f off-chain/Justfile frontend  → vite dev (:5173)
```

o desde `off-chain/`:

```bash
just frontend          # dev server
just frontend-build    # type-check + production build (vite build)
```

## Configuración

Necesita una **clave de proveedor externa de preprod** y la red. Se leen de la
raíz del repo (`.env.local` sobre `.env`); copiá `/.env.example` a `/.env.local`
y completá:

```
CARDANO_NETWORK=preprod
BLOCKFROST_PROJECT_ID=preprod...   # project id gratuito de https://blockfrost.io
```

Solo estas dos variables PÚBLICAS se inyectan al bundle. Los mnemónicos
(`MNEMONIC`, `ROLE_*_MNEMONIC`) viven en `off-chain/.env` (git-ignorado) y
**nunca** se leen ni empaquetan aquí.

## Corrida en vivo

Para una corrida real en preprod hacen falta (pendiente, V8 — human-gated):

- `BLOCKFROST_PROJECT_ID` de preprod en `/.env.local`.
- Una billetera CIP-30 en el navegador, en **preprod**, financiada (la del
  depositante A para financiar). Para la demo se importan los mnemónicos de los
  roles desde `../garantia-secrets/preprod-role-keys.json` (fuera del repo).

Sin clave ni billetera financiada, la UI carga igual: construye los términos,
muestra la cáscara y el selector de rol, y reporta con elegancia que falta la
clave o la billetera al intentar consultar la cadena o financiar.

> `expireUnclaimed` (devolución tras el vencimiento) y las demás transiciones
> del ciclo de vida se agregan en V7, cuando `contract.ts` las exporte; esta UI
> reusa lo disponible hoy (`fund`, lectura de estado).
