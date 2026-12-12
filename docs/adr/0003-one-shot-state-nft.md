# NFT de estado one-shot y un acuerdo por transacción

**Status:** accepted

Cada acuerdo acuña un **NFT de estado one-shot** al financiar (ligado a una entrada
consumida en la creación, como el patrón del gift-card del scaffold), y el validador
preserva su unicidad y continuidad en cada transición. Además, el MVP **restringe un
acuerdo por transacción**.

**Why:** enviar fondos a la dirección de script no ejecuta el spending validator ni
garantiza un estado válido; el NFT es lo que el lector off-chain reconoce como estado
auténtico y evita múltiples continuaciones. Limitar a un acuerdo por transacción cierra el
ataque de *double satisfaction* (reutilizar una misma salida de pago para dos
validadores) sin lógica adicional.

**Consequences:** un UTxO enviado al script sin el NFT no es un acuerdo; hace falta una vía
de recuperación de depósitos no reconocidos que no comprometa el principal.
