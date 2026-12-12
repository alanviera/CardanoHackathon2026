# Garantía contractual Cardano

Vocabulario del protocolo de **garantía contractual prefinanciada** sobre Cardano: una
persona bloquea fondos propios en un contrato que los devuelve o indemniza bajo reglas
verificables, aceptadas de antemano, con impugnación y arbitraje. Este glosario fija los
términos; no describe implementación.

## Actores

**Depositante**:
Persona que aporta el capital y acepta las condiciones; puede impugnar. En el caso de
referencia, el padre de familia. Se abrevia **A**.
_Avoid_: tomador, padre, dueño del dinero

**Beneficiario**:
Persona a cuyo favor se constituye la garantía y que puede presentar un reclamo. En el
caso de referencia, el propietario. Se abrevia **B**.
_Avoid_: acreedor, propietario, asegurado

**Certificador**:
Entidad o persona independiente que verifica evidencia externa y firma una atestación. El
protocolo usa tres certificadores con claves distintas.
_Avoid_: oráculo (eso es el mecanismo, no la persona), testigo, perito

**Árbitro**:
Tercero preaceptado que resuelve una disputa con un reparto acotado. No puede enviarse
fondos a sí mismo ni a terceros.
_Avoid_: juez, mediador, resolutor

## Conceptos del producto

**Garantía contractual prefinanciada**:
Depósito condicionado donde el propio depositante aporta el capital que respalda la
obligación. No hay transferencia de riesgo a un tercero.
_Avoid_: seguro de caución, póliza, fianza, escrow (en texto de usuario)

**Acuerdo**:
La relación garantizada entre A y B, con sus términos, activo, plazos, certificadores y
árbitro. Es la unidad que el protocolo representa y liquida.
_Avoid_: contrato (ambiguo con el validador), póliza, caso

**Principal**:
El capital bloqueado en el acuerdo, expresado en unidades mínimas de un único activo.
_Avoid_: depósito, monto, fondos, saldo

**Reclamo**:
Solicitud del beneficiario de cobrar (total o parcialmente) el principal por un
incumplimiento, dentro de los plazos pactados.
_Avoid_: demanda, denuncia, solicitud de pago

**Atestación**:
Declaración canónica y acotada que un certificador firma sobre un reclamo concreto
(acuerdo, versión, red, monto, ventana y evidencia). Firmar una atestación no certifica la
verdad del hecho externo.
_Avoid_: certificado, testimonio, dictamen, firma (a secas)

**Quórum 2/3**:
Regla por la que un reclamo requiere la firma de al menos dos de los tres certificadores
sobre exactamente la misma atestación.

**Impugnación**:
Acción del depositante que objeta un reclamo pendiente dentro del plazo y abre la disputa,
bloqueando la vía de pago ordinaria.
_Avoid_: apelación, objeción, oposición

**Contingencia**:
Salida preacordada que se aplica si una disputa vence sin resolución válida. En el MVP,
devolución del principal remanente al depositante.
_Avoid_: fallback, salida por defecto, plan B

## Estados del acuerdo

**FUNDED**:
El principal está bloqueado y los parámetros fijados; el acuerdo está vivo.

**CLAIM_PENDING**:
Existe un reclamo con quórum 2/3 a la espera de que venza la ventana de impugnación.

**DISPUTED**:
El depositante impugnó; la vía de pago ordinaria queda bloqueada hasta resolución o
contingencia.

**PAID / REFUNDED**:
Resultados terminales: el principal se repartió al beneficiario y/o se devolvió al
depositante según las reglas.

## Mecanismos on-chain

**NFT de estado**:
Token no fungible único (acuñado one-shot al financiar) que garantiza un solo estado
auténtico por acuerdo y su continuidad entre transiciones.
_Avoid_: token de continuidad, thread token, token de hilo

**Settings / pause_protocol**:
UTxO de configuración de la ContractsLibrary que el validador lee como entrada de
referencia; mientras el protocolo esté pausado, no libera fondos.

**Compromiso de términos** (`terms_hash`):
Hash de los términos fuera de cadena, serializados de forma canónica y versionada, que
ambas partes aceptaron. Compromete el contenido; no certifica su validez jurídica.
_Avoid_: hash del contrato, firma de términos

**Compromiso de evidencia** (`evidence_commitment`):
Referencia con aleatoriedad suficiente a un paquete de evidencia privada. Nunca expone
datos personales en cadena.
_Avoid_: hash de evidencia
