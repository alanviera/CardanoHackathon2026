# Cardano hace cumplir la liquidación; no es un registro

**Status:** accepted

La decisión de desembolso se aplica al gastar el UTxO bloqueado por el validador, no por
una orden de la aplicación. La app no tiene ninguna clave que permita redirigir
unilateralmente el principal. Elegimos esto porque el valor del producto es que las reglas
sobre los fondos se cumplan on-chain, no que la blockchain sea una bitácora de decisiones
tomadas fuera de ella.

**Consequences:** cada transición de estado es una transacción que alguien debe construir
y enviar; el código no actúa solo al llegar una fecha. La UX y el backend solo preparan
transacciones y notifican.
