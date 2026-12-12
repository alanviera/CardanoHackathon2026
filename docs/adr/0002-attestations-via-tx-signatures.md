# Atestaciones 2/3 por firmas de transacción

**Status:** accepted

Para el MVP, un reclamo se certifica con las **firmas de transacción** de al menos dos de
los tres certificadores (verificadas con `extra_signatories` en Aiken), en lugar de
mensajes Ed25519 firmados por separado y verificados dentro del validador.

**Considered Options:** (a) firmas de transacción — elegida; (b) atestaciones Ed25519
canónicas verificadas on-chain con separación de dominio.

**Why:** todos los campos del reclamo (acuerdo, monto, destinatarios, ventana) quedan
comprometidos por el cuerpo de la transacción que los certificadores co-firman, lo que
evita implementar y auditar verificación de firmas arbitrarias bajo presión de tiempo. La
opción (b) queda como trabajo posterior si se necesita desacoplar la atestación de la
transacción de liquidación.
