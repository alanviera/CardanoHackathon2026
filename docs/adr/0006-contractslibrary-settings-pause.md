# ContractsLibrary vía Settings / pause_protocol

**Status:** accepted

Satisfacemos el requisito obligatorio de usar la **ContractsLibrary** reutilizando la
integración de **Settings / `pause_protocol`** que el scaffold de `cardano-init` ya
cablea: el validador de garantía lee el Settings UTxO como entrada de referencia y
**rechaza liberar fondos mientras el protocolo esté pausado**.

**Why:** demuestra un uso real y verificable de un componente oficial sin construir una
integración nueva bajo presión de tiempo, y añade un interruptor de seguridad legítimo al
protocolo.

**Consequences:** el validador de Settings no está en `blueprint/plutus.json` (viene
precompilado en `@contracts-library/meshjs`); mantener pineadas y bumpeadas juntas las
versiones Aiken y npm de la biblioteca (es pre-release y no auditada).
