# Principal fijo en unidades nativas, sin oráculo de precio

**Status:** accepted

El principal se fija como una cantidad entera de un **único activo** (unidades mínimas) y
el contrato no convierte ni valora en fiat. El importe reclamable se expresa en ese mismo
activo.

**Why:** evita introducir un oráculo de precio y toda la complejidad de valoración y
reposición, que están fuera del alcance del MVP. Mantiene el validador determinista y
auditable.

**Consequences:** si el activo es ADA, la cantidad bloqueada es fija pero su valor fiat
varía; el acuerdo debe informar ese riesgo y no prometer cobertura de un monto fiat
futuro. Una cláusula de reposición por precio sería un producto posterior con su propio
oráculo.
