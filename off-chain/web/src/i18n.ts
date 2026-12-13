// Traducción de la maqueta: cambia los textos ya pintados (incluidos los modales)
// sin tocar los componentes. Español es el original; EN y PT salen de esta tabla.
export type Lang = "ES" | "EN" | "PT";
const KEY = "garantia.lang";
export const getLang = (): Lang => {
  const v = localStorage.getItem(KEY);
  return v === "EN" || v === "PT" ? v : "ES";
};

// [español, inglés, portugués]
const T: [string, string, string][] = [
  ["Garantía", "Guarantee", "Garantia"],
  ["en Cardano", "on Cardano", "na Cardano"],
  ["Bienvenida", "Welcome", "Boas-vindas"],
  ["Mi ahorro ·", "My savings ·", "Minha reserva ·"],
  ["Red de prueba · datos de ejemplo", "Test network · sample data", "Rede de teste · dados de exemplo"],
  ["¿Quién sos en este alquiler?", "Who are you in this rental?", "Quem é você neste aluguel?"],
  ["Tocá una carta para ver qué podés hacer.", "Tap a card to see what you can do.", "Toque um cartão para ver o que pode fazer."],
  ["Inquilino/a", "Tenant", "Inquilino/a"],
  ["Propietario/a", "Owner", "Proprietário/a"],
  ["Inmobiliaria", "Agency", "Imobiliária"],
  ["inquilino/a", "tenant", "inquilino/a"],
  ["propietario/a", "owner", "proprietário/a"],
  ["inmobiliaria", "agency", "imobiliária"],
  ["Depositás una vez, pagás el alquiler y al terminar el contrato te vuelve el 90 %.", "You deposit once, pay the rent, and get 90 % back when the lease ends.", "Você deposita uma vez, paga o aluguel e no fim do contrato recebe 90 % de volta."],
  ["Ves cada pago. Si faltan dos meses seguidos, la garantía se libera a tu favor.", "You see every payment. If two months in a row are missed, the deposit is released to you.", "Você vê cada pagamento. Se faltarem dois meses seguidos, a garantia é liberada para você."],
  ["Armás la propuesta y seguís tus contratos. Nunca tocás la plata.", "You draft the proposal and follow your leases. You never touch the money.", "Você monta a proposta e acompanha seus contratos. Nunca toca no dinheiro."],
  ["Tu nombre", "Your name", "Seu nome"],
  ["Seguir", "Continue", "Continuar"],
  ["Anterior", "Back", "Voltar"],
  ["La billetera la conectás recién cuando haya que firmar.", "You connect your wallet only when it's time to sign.", "Você conecta a carteira só na hora de assinar."],
  ["Reiniciar", "Restart", "Reiniciar"],
  ["Entrar", "Start", "Entrar"],
  ["Simular", "Simulate", "Simular"],
  ["Aceptar", "Accept", "Aceitar"],
  ["Resumen", "Summary", "Resumo"],
  ["Paso", "Step", "Passo"],
  ["de", "of", "de"],
  ["Pasos para empezar", "Steps to start", "Passos para começar"],
  ["¿Cuánto pagás de alquiler?", "How much rent do you pay?", "Quanto você paga de aluguel?"],
  ["Alquiler por mes", "Monthly rent", "Aluguel por mês"],
  ["Alquiler mensual en USD", "Monthly rent in USD", "Aluguel mensal em USD"],
  ["Escribí el monto o mové la barra. La garantía de ejemplo es de 3 meses de alquiler.", "Type the amount or move the slider. The sample deposit is 3 months of rent.", "Digite o valor ou mova a barra. A garantia de exemplo é de 3 meses de aluguel."],
  ["Duración del contrato", "Lease length", "Duração do contrato"],
  ["meses", "months", "meses"],
  ["Otro", "Other", "Outro"],
  ["Contrato", "Lease", "Contrato"],
  ["Ponés (3 meses)", "You put in (3 months)", "Você deposita (3 meses)"],
  ["Costos, 10 % (hipótesis)", "Costs, 10 % (assumption)", "Custos, 10 % (hipótese)"],
  ["Guardado, te vuelve al final", "Held, returned to you at the end", "Guardado, volta para você no fim"],
  ["Cubre", "Covers", "Cobre"],
  ["meses de alquiler. Sin rendimientos. Los costos se descuentan, no se suman.", "months of rent. No yield. Costs are deducted, not added.", "meses de aluguel. Sem rendimento. Os custos são descontados, não somados."],
  ["¿Qué pasa con la plata?", "What happens to the money?", "O que acontece com o dinheiro?"],
  ["Hoy", "Today", "Hoje"],
  ["Depositás USD", "You deposit USD", "Você deposita USD"],
  ["una sola vez, en vez de pagar un seguro.", "just once, instead of paying for insurance.", "uma única vez, em vez de pagar um seguro."],
  ["Durante los", "During the", "Durante os"],
  ["Quedan guardados", "Held", "Ficam guardados"],
  ["en Cardano. Nadie los puede mover por fuera de las reglas.", "on Cardano. Nobody can move them outside the rules.", "na Cardano. Ninguém pode movê-los fora das regras."],
  ["Al terminar", "At the end", "No fim"],
  ["Si se cumplió, te vuelven los", "If the lease was honored, you get back the", "Se foi cumprido, voltam para você os"],
  [". Si faltaron dos meses seguidos, los cobra el dueño.", ". If two months in a row were missed, the owner collects them.", ". Se faltaram dois meses seguidos, o proprietário os recebe."],
  ["Antes de aceptar, confirmá que entendés", "Before accepting, confirm you understand", "Antes de aceitar, confirme que entendeu"],
  ["Antes de enviar la propuesta, confirmá que la entendés", "Before sending the proposal, confirm you understand it", "Antes de enviar a proposta, confirme que entendeu"],
  ["El dueño ya aceptó", "The owner already accepted", "O proprietário já aceitou"],
  ["Quien alquila ya aceptó", "The tenant already accepted", "O inquilino já aceitou"],
  ["Pongo 3 meses de alquiler: el 10 % son costos y el resto queda guardado.", "I put in 3 months of rent: 10 % are costs and the rest is held.", "Deposito 3 meses de aluguel: 10 % são custos e o resto fica guardado."],
  ["El dueño cobra el saldo solo si faltan 2 meses seguidos, acreditados.", "The owner collects the balance only if 2 months in a row are missed and verified.", "O proprietário recebe o saldo só se faltarem 2 meses seguidos, comprovados."],
  ["Un solo mes sin pagar no alcanza para que cobre.", "A single unpaid month isn't enough for them to collect.", "Um só mês sem pagar não basta para ele receber."],
  ["Si cumplo el contrato, el saldo vuelve a mí al terminar.", "If I honor the lease, the balance comes back to me at the end.", "Se eu cumprir o contrato, o saldo volta para mim no fim."],
  ["Cobro el saldo solo con 2 meses seguidos impagos y acreditados.", "I collect the balance only with 2 verified unpaid months in a row.", "Recebo o saldo só com 2 meses seguidos sem pagamento, comprovados."],
  ["Firmaron las dos partes: la propuesta queda lista.", "Both parties signed: the proposal is ready.", "As duas partes assinaram: a proposta está pronta."],
  ["firmaste recién", "you just signed", "você acabou de assinar"],
  ["aceptó recién", "just accepted", "acabou de aceitar"],
  ["aceptó el 28/11", "accepted on 11/28", "aceitou em 28/11"],
  ["falta tu firma", "your signature is missing", "falta sua assinatura"],
  ["falta su firma", "their signature is missing", "falta a assinatura"],
  ["esperando que acepte", "waiting for acceptance", "aguardando aceite"],
  ["Firmar y depositar", "Sign and deposit", "Assinar e depositar"],
  ["Firmar y aceptar", "Sign and accept", "Assinar e aceitar"],
  ["Firmar y pagar", "Sign and pay", "Assinar e pagar"],
  ["Firmado y depositado", "Signed and deposited", "Assinado e depositado"],
  ["Sin movimiento de fondos", "No funds moved", "Sem movimentação de fundos"],
  ["Para depositar hace falta que el dueño acepte primero.", "The owner must accept before you can deposit.", "Para depositar, o proprietário precisa aceitar primeiro."],
  ["simular que el dueño acepta", "simulate the owner accepting", "simular que o proprietário aceita"],
  ["Maqueta:", "Mockup:", "Protótipo:"],
  ["Propuesta GAR-0412 · Depto 4.º B", "Proposal GAR-0412 · Apt 4B", "Proposta GAR-0412 · Apto 4.º B"],
  ["Resumen de tu garantía", "Your deposit summary", "Resumo da sua garantia"],
  ["Firmaste y depositaste en el paso anterior. Esto es lo que quedó registrado.", "You signed and deposited in the previous step. This is what was recorded.", "Você assinou e depositou no passo anterior. Isto é o que ficou registrado."],
  ["Firmas", "Signatures", "Assinaturas"],
  ["Ir a mi tablero", "Go to my dashboard", "Ir para meu painel"],
  ["Probar la firma real en preprod", "Try the real signature on preprod", "Testar a assinatura real na preprod"],
  ["Mi garantía", "My deposit", "Minha garantia"],
  ["Pagos", "Payments", "Pagamentos"],
  ["Reglas", "Rules", "Regras"],
  ["Ver como", "View as", "Ver como"],
  ["tUSD guardados", "tUSD held", "tUSD guardados"],
  ["Activa", "Active", "Ativa"],
  ["Cubre 2,7 meses de alquiler", "Covers 2.7 months of rent", "Cobre 2,7 meses de aluguel"],
  ["Si cumplís, al final vuelven a vos.", "If you honor the lease, it comes back to you at the end.", "Se você cumprir, no fim volta para você."],
  ["Cubre 2,7 meses de alquiler. Si faltan dos meses seguidos, se libera a tu favor.", "Covers 2.7 months of rent. If two months in a row are missed, it's released to you.", "Cobre 2,7 meses de aluguel. Se faltarem dois meses seguidos, é liberada para você."],
  ["Próximo pago", "Next payment", "Próximo pagamento"],
  ["Próximo cobro", "Next collection", "Próximo recebimento"],
  ["Próximo cobro de alquiler", "Next rent collection", "Próximo recebimento de aluguel"],
  ["Meses al día", "Months up to date", "Meses em dia"],
  ["Pusiste / costos", "You put in / costs", "Você depositou / custos"],
  ["Depositado / costos", "Deposited / costs", "Depositado / custos"],
  ["Fin del contrato", "Lease end", "Fim do contrato"],
  ["Ver mis pagos", "See my payments", "Ver meus pagamentos"],
  ["Ver los pagos", "See payments", "Ver os pagamentos"],
  ["Ir a pagar", "Go pay", "Ir pagar"],
  ["Contrato cumplido", "Lease completed", "Contrato cumprido"],
  ["pagado", "paid", "pago"],
  ["primer año", "first year", "primeiro ano"],
  ["Ver el cierre", "See the closing", "Ver o encerramento"],
  ["Tablero de", "Dashboard of", "Painel de"],
  ["· datos de ejemplo", "· sample data", "· dados de exemplo"],
  ["Empezar de nuevo", "Start over", "Começar de novo"],
  ["Secciones", "Sections", "Seções"],
  ["Contrato mes a mes", "Lease month by month", "Contrato mês a mês"],
  ["Mostrar el contrato mes a mes", "Show the lease month by month", "Mostrar o contrato mês a mês"],
  ["Achicar", "Collapse", "Recolher"],
  ["Mes anterior", "Previous month", "Mês anterior"],
  ["Mes siguiente", "Next month", "Próximo mês"],
  ["Ir a un mes del contrato", "Go to a lease month", "Ir para um mês do contrato"],
  ["▶ Avanzar los meses", "▶ Play the months", "▶ Avançar os meses"],
  ["Hay un impago · ponerse al día", "There's an unpaid month · catch up", "Há um mês em atraso · regularizar"],
  ["Tus pagos", "Your payments", "Seus pagamentos"],
  ["Al día", "Up to date", "Em dia"],
  ["al día", "up to date", "em dia"],
  ["Mes actual", "Current month", "Mês atual"],
  ["sin pagos pendientes", "no pending payments", "sem pagamentos pendentes"],
  ["Monto del mes", "Amount this month", "Valor do mês"],
  ["alquiler del Depto 4.º B", "rent for Apt 4B", "aluguel do Apto 4.º B"],
  ["Deuda pendiente", "Outstanding debt", "Dívida pendente"],
  ["Deuda ·", "Debt ·", "Dívida ·"],
  ["Pagado", "Paid", "Pago"],
  ["Cobrado", "Collected", "Recebido"],
  ["Pendiente", "Pending", "Pendente"],
  ["Pagado · esperando depósito al dueño", "Paid · awaiting transfer to owner", "Pago · aguardando repasse ao proprietário"],
  ["Esperando depósito al dueño", "Awaiting transfer to owner", "Aguardando repasse ao proprietário"],
  ["Impago acreditado", "Verified unpaid", "Atraso comprovado"],
  ["Ver el detalle del pago", "See payment details", "Ver detalhe do pagamento"],
  ["En camino a tu cuenta", "On its way to your account", "A caminho da sua conta"],
  ["Pagar", "Pay", "Pagar"],
  ["A pagar", "To pay", "A pagar"],
  ["Vence", "Due", "Vence"],
  ["Estado", "Status", "Status"],
  ["Fecha de pago", "Payment date", "Data de pagamento"],
  ["Moneda", "Currency", "Moeda"],
  ["Medio", "Method", "Meio"],
  ["Llegó al dueño", "Reached the owner", "Chegou ao proprietário"],
  ["Llegó a tu cuenta", "Reached your account", "Chegou à sua conta"],
  ["Transacción", "Transaction", "Transação"],
  ["Pesos → tUSD", "Pesos → tUSD", "Pesos → tUSD"],
  ["Contrato cumplido · 12 de 12 meses pagados", "Lease completed · 12 of 12 months paid", "Contrato cumprido · 12 de 12 meses pagos"],
  ["Al finalizarlo, el saldo guardado vuelve a vos: 2.025 tUSD.", "When you close it, the held balance comes back to you: 2,025 tUSD.", "Ao encerrar, o saldo guardado volta para você: 2.025 tUSD."],
  ["Finalizar contrato", "End lease", "Encerrar contrato"],
  ["Proponer renovación", "Propose renewal", "Propor renovação"],
  ["Plazo de la renovación", "Renewal term", "Prazo da renovação"],
  ["Enviar propuesta", "Send proposal", "Enviar proposta"],
  ["Ver la devolución", "See the refund", "Ver a devolução"],
  ["✓ Contrato finalizado · devolución confirmada", "✓ Lease ended · refund confirmed", "✓ Contrato encerrado · devolução confirmada"],
  ["Volvieron", "Returned", "Voltaram"],
  ["Acuerdo GAR-0412", "Agreement GAR-0412", "Acordo GAR-0412"],
  ["Inicio", "Start", "Início"],
  ["Plazo", "Term", "Prazo"],
  ["Probar la regla de impago", "Try the non-payment rule", "Testar a regra de inadimplência"],
  ["Tocá desde qué mes se deja de pagar.", "Tap the month when payments stop.", "Toque o mês em que os pagamentos param."],
  ["Contratos", "Leases", "Contratos"],
  ["Estado de situación", "Status report", "Situação geral"],
  ["Tus contratos", "Your leases", "Seus contratos"],
  ["Nueva propuesta", "New proposal", "Nova proposta"],
  ["Atender", "Needs action", "Atenção"],
  ["Avisado", "Notified", "Avisado"],
  ["Contratos activos", "Active leases", "Contratos ativos"],
  ["Subió", "Up", "Subiu"],
  ["Bajó", "Down", "Caiu"],
  ["vs. abril", "vs. April", "vs. abril"],
  ["para atender", "need action", "precisam de atenção"],
  ["Garantías guardadas", "Deposits held", "Garantias guardadas"],
  ["en Cardano · no las podés mover", "on Cardano · you can't move them", "na Cardano · você não pode movê-las"],
  ["Alquileres del mes", "Rent this month", "Aluguéis do mês"],
  ["de los contratos activos", "from active leases", "dos contratos ativos"],
  ["Tus honorarios del mes", "Your fees this month", "Seus honorários do mês"],
  ["hipótesis: 5 % del alquiler", "assumption: 5 % of rent", "hipótese: 5 % do aluguel"],
  ["Alquiler", "Rent", "Aluguel"],
  ["Avance", "Progress", "Andamento"],
  ["Honorarios", "Fees", "Honorários"],
  ["Acciones", "Actions", "Ações"],
  ["Informar", "Report", "Informar"],
  ["Informado ✓", "Reported ✓", "Informado ✓"],
  ["Seguimiento", "Follow", "Acompanhar"],
  ["En seguimiento", "Following", "Acompanhando"],
  ["2 impagos seguidos", "2 unpaid in a row", "2 atrasos seguidos"],
  ["1 mes sin acreditar", "1 month not credited", "1 mês não creditado"],
  ["Falta que acepte el propietario", "Owner hasn't accepted yet", "Falta o proprietário aceitar"],
  ["2 impagos seguidos · liquidación posible", "2 unpaid in a row · payout possible", "2 atrasos seguidos · liquidação possível"],
  ["1 mes sin acreditar · no habilita cobro", "1 month not credited · no payout", "1 mês não creditado · não libera"],
  ["La inmobiliaria ve el estado y avisa a las partes. Nunca puede mover fondos. Direcciones y montos de ejemplo.", "The agency sees the status and notifies the parties. It can never move funds. Sample addresses and amounts.", "A imobiliária vê a situação e avisa as partes. Nunca pode mover fundos. Endereços e valores de exemplo."],
  ["La inmobiliaria arma propuestas y sigue sus contratos. Nunca puede mover fondos. Direcciones de ejemplo.", "The agency drafts proposals and follows its leases. It can never move funds. Sample addresses.", "A imobiliária monta propostas e acompanha seus contratos. Nunca pode mover fundos. Endereços de exemplo."],
  ["Contratos de la cartera", "Portfolio leases", "Contratos da carteira"],
  ["Reglas de cada contrato", "Rules for each lease", "Regras de cada contrato"],
  ["Tocá un contrato para ver su acuerdo y sus reglas · datos de ejemplo", "Tap a lease to see its agreement and rules · sample data", "Toque um contrato para ver o acordo e as regras · dados de exemplo"],
  ["Inquilino/a", "Tenant", "Inquilino/a"],
  ["sin empezar", "not started", "não iniciado"],
  ["Hay dos meses seguidos sin pagar: si 2 de 3 verificadores los acreditan y no hay disputa, el propietario puede cobrar el saldo guardado, una sola vez.", "Two months in a row unpaid: if 2 of 3 verifiers confirm it and there's no dispute, the owner can collect the held balance, once.", "Dois meses seguidos sem pagamento: se 2 de 3 verificadores comprovarem e não houver disputa, o proprietário pode receber o saldo guardado, uma única vez."],
  ["Hay un mes sin acreditar. Solo no alcanza para cobrar: si el próximo se paga, vuelve a estar al día.", "One month not credited. Alone it's not enough to collect: if the next one is paid, it's back up to date.", "Há um mês não creditado. Sozinho não basta para receber: se o próximo for pago, volta a ficar em dia."],
  ["La propuesta espera la firma del propietario. Hasta que firmen las dos partes, no hay depósito ni reglas activas.", "The proposal awaits the owner's signature. Until both sign, there's no deposit and no active rules.", "A proposta aguarda a assinatura do proprietário. Até as duas partes assinarem, não há depósito nem regras ativas."],
  ["Al día. Si se cumple hasta el final, el saldo vuelve a quien alquila.", "Up to date. If honored to the end, the balance returns to the tenant.", "Em dia. Se cumprido até o fim, o saldo volta ao inquilino."],
  ["Un solo mes sin pagar no alcanza. Cada pago cubre primero el mes más viejo.", "A single unpaid month isn't enough. Each payment covers the oldest month first.", "Um só mês sem pagar não basta. Cada pagamento cobre primeiro o mês mais antigo."],
  ["Se cobra una sola vez y entero. Con una disputa abierta, la plata no se libera.", "It's collected once and in full. With an open dispute, the money isn't released.", "É recebido uma única vez e inteiro. Com uma disputa aberta, o dinheiro não é liberado."],
  ["Inmobiliaria Sur no puede mover la plata por fuera de estas reglas.", "Inmobiliaria Sur can't move the money outside these rules.", "A Inmobiliaria Sur não pode mover o dinheiro fora destas regras."],
  ["Cancelar", "Cancel", "Cancelar"],
  ["Confirmar", "Confirm", "Confirmar"],
  ["Cerrar", "Close", "Fechar"],
  ["Guardar", "Save", "Salvar"],
  ["Sí, enviar", "Yes, send", "Sim, enviar"],
  ["Sí, finalizar", "Yes, end it", "Sim, encerrar"],
  ["Sí, borrar todo", "Yes, delete everything", "Sim, apagar tudo"],
  ["Sí, cerrar sesión", "Yes, sign out", "Sim, sair"],
  ["¿Finalizar el contrato?", "End the lease?", "Encerrar o contrato?"],
  ["¿Enviar la propuesta de renovación?", "Send the renewal proposal?", "Enviar a proposta de renovação?"],
  ["¿Reiniciar la demo y borrar todo?", "Restart the demo and delete everything?", "Reiniciar a demo e apagar tudo?"],
  ["¿Cerrar sesión?", "Sign out?", "Sair?"],
  ["Se borran el rol, el nombre, la billetera conectada, los tildes, las firmas y los pagos simulados de este navegador. No se puede deshacer.", "This deletes the role, name, connected wallet, checkboxes, signatures and simulated payments in this browser. It can't be undone.", "Apaga o papel, o nome, a carteira conectada, as marcações, as assinaturas e os pagamentos simulados deste navegador. Não pode ser desfeito."],
  ["Se desconecta tu billetera y volvés al inicio. Los datos de ejemplo de este navegador se borran.", "Your wallet is disconnected and you go back to the start. Sample data in this browser is deleted.", "Sua carteira é desconectada e você volta ao início. Os dados de exemplo deste navegador são apagados."],
  ["Se cierra la garantía y los", "The deposit is closed and the", "A garantia é encerrada e os"],
  ["con las mismas reglas. Hasta que la acepte, no cambia nada.", "with the same rules. Until it's accepted, nothing changes.", "com as mesmas regras. Até ser aceita, nada muda."],
  ["Notificaciones", "Notifications", "Notificações"],
  ["Marcar todo como leído", "Mark all as read", "Marcar tudo como lido"],
  ["Impago", "Unpaid", "Atraso"],
  ["Reclamo", "Claim", "Reclamação"],
  ["Propuesta", "Proposal", "Proposta"],
  ["Renovación", "Renewal", "Renovação"],
  ["Vencimiento", "Due date", "Vencimento"],
  ["Finalización", "Ending", "Encerramento"],
  ["hoy", "today", "hoje"],
  ["ayer", "yesterday", "ontem"],
  ["recién", "just now", "agora"],
  ["hace 2 días", "2 days ago", "há 2 dias"],
  ["hace 3 días", "3 days ago", "há 3 dias"],
  ["Contrato cumplido: ya se puede finalizar y devolver la garantía.", "Lease completed: it can now be ended and the deposit returned.", "Contrato cumprido: já pode ser encerrado e a garantia devolvida."],
  ["Contrato finalizado: volvieron 2.025 tUSD a tu billetera.", "Lease ended: 2,025 tUSD returned to your wallet.", "Contrato encerrado: 2.025 tUSD voltaram para sua carteira."],
  ["Belgrano 1820, 2.º A: dos meses seguidos sin pagar. La liquidación se puede habilitar.", "Belgrano 1820, 2A: two months in a row unpaid. The payout can be enabled.", "Belgrano 1820, 2.º A: dois meses seguidos sem pagamento. A liquidação pode ser liberada."],
  ["Av. Rivadavia 640: Sofía L. abrió una disputa por el pago de abril.", "Av. Rivadavia 640: Sofía L. opened a dispute over April's payment.", "Av. Rivadavia 640: Sofía L. abriu uma disputa pelo pagamento de abril."],
  ["Gorriti 4410: falta que el propietario acepte.", "Gorriti 4410: the owner hasn't accepted yet.", "Gorriti 4410: falta o proprietário aceitar."],
  ["Humboldt 1550: vence en 3 meses. Podés proponer la renovación.", "Humboldt 1550: ends in 3 months. You can propose a renewal.", "Humboldt 1550: vence em 3 meses. Você pode propor a renovação."],
  ["Billetera", "Wallet", "Carteira"],
  ["Sin conectar", "Not connected", "Não conectada"],
  ["Conectar billetera", "Connect wallet", "Conectar carteira"],
  ["Cambiar o desconectar billetera", "Change or disconnect wallet", "Trocar ou desconectar carteira"],
  ["Configuración", "Settings", "Configurações"],
  ["Cerrar sesión", "Sign out", "Sair"],
  ["Ingresar", "Sign in", "Entrar"],
  ["Ingresar a tu garantía", "Sign in to your deposit", "Entrar na sua garantia"],
  ["Tu cuenta es tu billetera: no hay contraseña. Maqueta: entrás como Lucía con datos de ejemplo.", "Your account is your wallet: there's no password. Mockup: you sign in as Lucía with sample data.", "Sua conta é sua carteira: não há senha. Protótipo: você entra como Lucía com dados de exemplo."],
  ["Desconectar", "Disconnect", "Desconectar"],
  ["Avisos de vencimiento por mail", "Due-date reminders by email", "Avisos de vencimento por e-mail"],
  ["Avisar antes", "Remind me", "Avisar antes"],
  ["Mostrar montos en", "Show amounts in", "Mostrar valores em"],
  ["Maqueta: estas preferencias no cambian nada todavía.", "Mockup: these preferences don't change anything yet.", "Protótipo: estas preferências ainda não mudam nada."],
  ["¿Con qué billetera seguís?", "Which wallet will you use?", "Com qual carteira você continua?"],
  ["Elegí tu billetera", "Choose your wallet", "Escolha sua carteira"],
  ["quiere conectarse a tu billetera", "wants to connect to your wallet", "quer se conectar à sua carteira"],
  ["Va a ver tu dirección y pedirte que firmes. No puede mover fondos sin tu firma.", "It will see your address and ask you to sign. It can't move funds without your signature.", "Vai ver seu endereço e pedir sua assinatura. Não pode mover fundos sem sua assinatura."],
  ["Conectar", "Connect", "Conectar"],
  ["Revisá y firmá", "Review and sign", "Revise e assine"],
  ["Comisión de red", "Network fee", "Taxa de rede"],
  ["Costos externos", "External costs", "Custos externos"],
  ["Es lo que cobran la red de Cardano y la conversión.", "This is what the Cardano network and the conversion charge.", "É o que cobram a rede Cardano e a conversão."],
  ["≈ 9,40 USD de red y conversión", "≈ 9.40 USD network and conversion", "≈ 9,40 USD de rede e conversão"],
  ["Queda registrado en Cardano y se confirma en unos segundos.", "It's recorded on Cardano and confirmed in a few seconds.", "Fica registrado na Cardano e se confirma em alguns segundos."],
  ["Pago enviado", "Payment sent", "Pagamento enviado"],
  ["Listo", "Done", "Pronto"],
  ["Garantía en Cardano", "Deposit on Cardano", "Garantia na Cardano"],
  ["Algo se trabó en la demo", "Something got stuck in the demo", "Algo travou na demo"],
  ["Reiniciar la demo", "Restart the demo", "Reiniciar a demo"],
  ["Esto no se puede deshacer", "This can't be undone", "Isto não pode ser desfeito"],
  ["Mantené apretado para cobrar", "Press and hold to collect", "Mantenha pressionado para receber"],
  ["Impagos seguidos acreditados", "Verified unpaid months in a row", "Atrasos seguidos comprovados"],
  ["Revisión", "Review", "Revisão"],
  ["sin disputas abiertas", "no open disputes", "sem disputas abertas"],
  ["Recibís", "You receive", "Você recebe"],
  ["2.025 tUSD, todo el saldo", "2,025 tUSD, the whole balance", "2.025 tUSD, todo o saldo"],
  ["Te debían", "You were owed", "Deviam a você"],
  ["Liquidada al propietario · una sola vez", "Paid out to the owner · once", "Liquidada ao proprietário · uma única vez"],
  ["Volver a mi resumen", "Back to my summary", "Voltar ao meu resumo"],
  ["Volver a mi garantía", "Back to my deposit", "Voltar à minha garantia"],
  ["Cumpliste. Volvió a tu billetera", "You honored it. It's back in your wallet", "Você cumpriu. Voltou para sua carteira"],
  ["el 90 % de los 2.250 que pusiste", "90 % of the 2,250 you put in", "90 % dos 2.250 que você depositou"],
  ["En la cadena", "On-chain", "Na blockchain"],
  ["Lo que tenés guardado y vuelve a vos al terminar el contrato", "What you have held, returned to you when the lease ends", "O que você tem guardado e volta para você no fim do contrato"],
  ["Ver y pagar", "View and pay", "Ver e pagar"],
  ["Mostrar", "Show", "Mostrar"],
  ["Demo", "Demo", "Demo"],
  ["Idioma", "Language", "Idioma"],
  ["Red de prueba Cardano (preprod) · la app no custodia ni puede mover el depósito · pagos en pesos, identidad y verificación de impagos con datos de ejemplo · Cardano™ es marca de Cardano Foundation; proyecto independiente.", "Cardano test network (preprod) · the app doesn't hold or move the deposit · peso payments, identity and non-payment checks use sample data · Cardano™ is a trademark of the Cardano Foundation; independent project.", "Rede de teste Cardano (preprod) · o app não custodia nem pode mover o depósito · pagamentos em pesos, identidade e verificação de atrasos com dados de exemplo · Cardano™ é marca da Cardano Foundation; projeto independente."],
  // Administración general
  ["Administración", "Administration", "Administração"],
  ["Vista general", "Overview", "Visão geral"],
  ["Inmobiliarias", "Agencies", "Imobiliárias"],
  ["Reclamos", "Disputes", "Reclamações"],
  ["Todos los contratos", "All leases", "Todos os contratos"],
  ["Contratos totales", "Total leases", "Contratos totais"],
  ["Fondos en garantía", "Funds in deposits", "Fundos em garantia"],
  ["Impagos abiertos", "Open non-payments", "Atrasos abertos"],
  ["Reclamos abiertos", "Open disputes", "Reclamações abertas"],
  ["Verificadores", "Verifiers", "Verificadores"],
  ["Ver", "View", "Ver"],
  ["Pausar", "Pause", "Pausar"],
  ["Pausada", "Paused", "Pausada"],
  ["Reanudar", "Resume", "Retomar"],
  ["Resolver", "Resolve", "Resolver"],
  ["Resuelto", "Resolved", "Resolvido"],
  ["Abierto", "Open", "Aberto"],
  ["Administrador", "Administrator", "Administrador"],
  ["Activa", "Active", "Ativa"],
  ["Todas", "All", "Todas"],
  ["y", "and", "e"],
  ["lo abrió", "opened by", "aberta por"],
  ["hace", "", "há"],
  ["Medio de pago", "Payment method", "Forma de pagamento"],
  ["Datos de cobro", "Payout details", "Dados de recebimento"],
  ["Medio de pago del alquiler", "Rent payment method", "Forma de pagamento do aluguel"],
  ["Datos de cobro del alquiler", "Rent payout details", "Dados de recebimento do aluguel"],
  ["Esto no es parte de la garantía. La garantía se depositó una sola vez y queda guardada en Cardano; acá se configura cómo se paga y se cobra el alquiler de cada mes. Lo podés cambiar cuando quieras.", "This isn't part of the deposit. The deposit was made once and stays on Cardano; here you set how the monthly rent is paid and received. You can change it anytime.", "Isto não faz parte da garantia. A garantia foi depositada uma única vez e fica na Cardano; aqui se configura como o aluguel de cada mês é pago e recebido. Pode mudar quando quiser."],
  ["Pagás con", "You pay with", "Você paga com"],
  ["Cobrás en", "You receive in", "Você recebe em"],
  ["Pesos", "Pesos", "Pesos"],
  ["Dólares", "Dollars", "Dólares"],
  ["Tarjeta", "Card", "Cartão"],
  ["Cambiar", "Change", "Alterar"],
  ["Agregar cuenta", "Add account", "Adicionar conta"],
  ["CBU, CVU o alias", "CBU, CVU or alias", "CBU, CVU ou alias"],
  ["Titular de la cuenta", "Account holder", "Titular da conta"],
  ["Moneda de la cuenta", "Account currency", "Moeda da conta"],
  ["Dirección de tu billetera de Cardano", "Your Cardano wallet address", "Endereço da sua carteira Cardano"],
  ["¿Guardar los datos de cobro?", "Save payout details?", "Salvar os dados de recebimento?"],
  ["Sí, guardar", "Yes, save", "Sim, salvar"],
  ["Sí, pagar", "Yes, pay", "Sim, pagar"],
  ["Maqueta: usá datos de ejemplo, no tu cuenta real. No se guarda en ningún servidor.", "Mockup: use sample data, not your real account. Nothing is saved on any server.", "Protótipo: use dados de exemplo, não sua conta real. Nada é salvo em servidor."],
  ["Conversión", "Conversion", "Conversão"],
  ["Detalles del contrato", "Lease details", "Detalhes do contrato"],
  ["Valor del alquiler por mes", "Monthly rent", "Valor do aluguel por mês"],
  ["La podés cambiar después.", "You can change it later.", "Você pode mudar depois."],
  ["Avanzar los meses", "Play the months", "Avançar os meses"],
  ["Pausar", "Pause", "Pausar"],
  ["Mostrar los meses", "Show the months", "Mostrar os meses"],
  ["vence el 10", "due on the 10th", "vence dia 10"],
  ["Vence el 10", "Due on the 10th", "Vence dia 10"],
  ["Pagás", "You pay", "Você paga"],
  ["Lo paga", "Paid by", "Pago por"],
  ["Depto 4.º B · garantía en Cardano", "Apt 4B · guarantee on Cardano", "Apto 4.º B · garantia na Cardano"],
  ["2.250 depositados · 2.025 guardados · cubre 2,7 meses", "2,250 deposited · 2,025 held · covers 2.7 months", "2.250 depositados · 2.025 guardados · cobre 2,7 meses"],
  ["pesos en tu cuenta", "pesos to your account", "pesos na sua conta"],
  ["dólares en tu cuenta", "dollars to your account", "dólares na sua conta"],
  ["tu billetera de Cardano", "your Cardano wallet", "sua carteira Cardano"],
  ["Se cobra una sola vez y entero: sin pagos parciales ni doble cobro.", "Collected once and in full: no partial payments or double charges.", "Recebe-se uma única vez e por inteiro: sem pagamentos parciais nem cobrança dupla."],
  ["Con una disputa abierta, la plata no se libera hasta resolverla.", "With an open dispute, the money isn't released until it's resolved.", "Com uma disputa aberta, o dinheiro não é liberado até ser resolvida."],
  ["Si nadie reclama antes de la fecha de fin, el saldo vuelve solo a quien lo depositó.", "If nobody files a claim before the end date, the balance goes back on its own to whoever deposited it.", "Se ninguém reclamar antes da data de fim, o saldo volta sozinho para quem o depositou."],
  ["Los impagos los acreditan 2 de 3 verificadores independientes antes de cualquier cobro.", "Missed payments are confirmed by 2 of 3 independent verifiers before any collection.", "Os atrasos são comprovados por 2 de 3 verificadores independentes antes de qualquer cobrança."],
  ["Se cobra una sola vez y entero. Con una disputa abierta, la plata no se libera.", "Collected once and in full. With an open dispute, the money isn't released.", "Recebe-se uma única vez e por inteiro. Com uma disputa aberta, o dinheiro não é liberado."],
  ["Predeterminado", "Default", "Padrão"],
  ["Seguir a la billetera", "Continue to wallet", "Continuar na carteira"],
  ["Transferencia en pesos", "Peso transfer", "Transferência em pesos"],
  ["Transferencia en dólares", "Dollar transfer", "Transferência em dólares"],
  ["Conectado", "Connected", "Conectado"],
  ["Sí, conectar", "Yes, connect", "Sim, conectar"],
  ["Tarjeta de débito", "Debit card", "Cartão de débito"],
  ["Billetera de Cardano", "Cardano wallet", "Carteira Cardano"],
  ["Duración", "Length", "Duração"],
  ["Forma de pago de la mensualidad", "How the monthly rent is paid", "Forma de pagamento da mensalidade"],
  ["Se convierte sola: el dueño cobra en lo que elija. La podés cambiar después.", "It converts on its own: the owner receives in whatever they choose. You can change it later.", "A conversão é automática: o proprietário recebe no que escolher. Você pode mudar depois."],
  ["administración", "administration", "administração"],
  ["Mayo 2027 · todas las inmobiliarias · datos de ejemplo", "May 2027 · all agencies · sample data", "Maio 2027 · todas as imobiliárias · dados de exemplo"],
  ["en Cardano · nadie los puede mover", "on Cardano · nobody can move them", "na Cardano · ninguém pode movê-los"],
  ["2 meses seguidos", "2 months in a row", "2 meses seguidos"],
  ["Verificadores: 3 activos", "Verifiers: 3 active", "Verificadores: 3 ativos"],
  ["Altas, cartera y estado de cada una · datos de ejemplo", "Sign-ups, portfolio and status of each · sample data", "Cadastros, carteira e situação de cada uma · dados de exemplo"],
  ["Fondos", "Funds", "Fundos"],
  ["Impagos", "Unpaid", "Atrasos"],
  ["Pausar impide armar propuestas nuevas. Los contratos vigentes y su plata siguen sus reglas en Cardano.", "Pausing blocks new proposals. Current leases and their money keep following their rules on Cardano.", "Pausar impede novas propostas. Os contratos vigentes e o dinheiro seguem suas regras na Cardano."],
  ["Disputas abiertas por inquilinos o propietarios · datos de ejemplo", "Disputes opened by tenants or owners · sample data", "Disputas abertas por inquilinos ou proprietários · dados de exemplo"],
  ["Mientras un reclamo está abierto, la garantía de ese contrato no se libera.", "While a dispute is open, that lease's deposit isn't released.", "Enquanto uma reclamação está aberta, a garantia desse contrato não é liberada."],
  ["Dice que pagó abril y no figura acreditado.", "Says April was paid but it isn't credited.", "Diz que pagou abril e não aparece creditado."],
  ["Pide liquidar la garantía por dos meses impagos.", "Asks to pay out the deposit for two unpaid months.", "Pede a liquidação da garantia por dois meses em atraso."],
  ["Pago en pesos acreditado con otra cotización.", "Peso payment credited at a different rate.", "Pagamento em pesos creditado com outra cotação."],
  ["Sí, pausar", "Yes, pause", "Sim, pausar"],
  ["Sí, reanudar", "Yes, resume", "Sim, retomar"],
  ["Sí, resolver", "Yes, resolve", "Sim, resolver"],
  ["Vuelve a poder armar propuestas nuevas.", "It can draft new proposals again.", "Volta a poder montar novas propostas."],
  ["No va a poder armar propuestas nuevas. Los contratos vigentes no cambian y nadie puede mover la plata guardada.", "It won't be able to draft new proposals. Current leases don't change and nobody can move the held money.", "Não poderá montar novas propostas. Os contratos vigentes não mudam e ninguém pode mover o dinheiro guardado."],
  ["Filtrar por inmobiliaria", "Filter by agency", "Filtrar por imobiliária"],
  ["Inquilino/a", "Tenant", "Inquilino/a"],
  ["Conectada · addr_test1…9k2f", "Connected · addr_test1…9k2f", "Conectada · addr_test1…9k2f"],
  ["Maqueta: no se conecta nada real.", "Mockup: nothing real is connected.", "Protótipo: nada real é conectado."],
];
const MES: [string, string, string][] = [
  ["enero", "January", "janeiro"], ["febrero", "February", "fevereiro"], ["marzo", "March", "março"],
  ["abril", "April", "abril"], ["mayo", "May", "maio"], ["junio", "June", "junho"],
  ["julio", "July", "julho"], ["agosto", "August", "agosto"], ["septiembre", "September", "setembro"],
  ["octubre", "October", "outubro"], ["noviembre", "November", "novembro"], ["diciembre", "December", "dezembro"],
  ["Ene", "Jan", "Jan"], ["Feb", "Feb", "Fev"], ["Mar", "Mar", "Mar"], ["Abr", "Apr", "Abr"], ["May", "May", "Mai"],
  ["Jun", "Jun", "Jun"], ["Jul", "Jul", "Jul"], ["Ago", "Aug", "Ago"], ["Sep", "Sep", "Set"], ["Oct", "Oct", "Out"],
  ["Nov", "Nov", "Nov"], ["Dic", "Dec", "Dez"],
];
const ALL = [...T, ...MES];
const mesRe = MES.slice(0, 12).map((m) => m[0]).join("|");
const tm = (es: string, i: number) => MES.find((m) => m[0] === es)?.[i] ?? es;
// Frases con partes variables: [regex, en(m), pt(m)]
const P: [RegExp, (m: string[]) => string, (m: string[]) => string][] = [
  [/^Cuenta de (.+)$/, (m) => `${m[1]}'s account`, (m) => `Conta de ${m[1]}`],
  [/^Notificaciones, (\d+) sin leer$/, (m) => `Notifications, ${m[1]} unread`, (m) => `Notificações, ${m[1]} não lidas`],
  [/^(\d+) de (\d+)$/, (m) => `${m[1]} of ${m[2]}`, (m) => `${m[1]} de ${m[2]}`],
  [/^(\d+) meses · hasta (.+)$/, (m) => `${m[1]} months · until ${m[2]}`, (m) => `${m[1]} meses · até ${m[2]}`],
  [/^(\d+) meses$/, (m) => `${m[1]} months`, (m) => `${m[1]} meses`],
  [/^Mes (\d+) de (\d+) · (\w+)$/, (m) => `Month ${m[1]} of ${m[2]} · ${tm(m[3], 1)}`, (m) => `Mês ${m[1]} de ${m[2]} · ${tm(m[3], 2)}`],
  [new RegExp(`^(${mesRe}): (\\w+)$`), (m) => `${tm(m[1], 1)}: ${m[2] === "pagado" ? "paid" : m[2]}`, (m) => `${tm(m[1], 2)}: ${m[2] === "pagado" ? "pago" : m[2]}`],
  [/^Pagos de (.+)$/, (m) => `${m[1]}'s payments`, (m) => `Pagamentos de ${m[1]}`],
  [/^Garantía de 3 meses: (.+) depositados, (.+) guardados \(cubre 2,7 meses\)\.$/, (m) => `3-month guarantee: ${m[1]} deposited, ${m[2]} held (covers 2.7 months).`, (m) => `Garantia de 3 meses: ${m[1]} depositados, ${m[2]} guardados (cobre 2,7 meses).`],
  [/^Garantía de ([^\d].*)$/, (m) => `${m[1]}'s guarantee`, (m) => `Garantia de ${m[1]}`],
  [/^Alquiler de (\w+)$/, (m) => `${tm(m[1], 1)} rent`, (m) => `Aluguel de ${tm(m[1], 2)}`],
  [/^Si se cumple el contrato, el saldo guardado vuelve a (.+) al terminar\.$/, (m) => `If the lease is honored, the held balance goes back to ${m[1]} at the end.`, (m) => `Se o contrato for cumprido, o saldo guardado volta para ${m[1]} no fim.`],
  [/^Si se cumple el contrato, el saldo vuelve a (.+) al terminar\.$/, (m) => `If the lease is honored, the balance goes back to ${m[1]} at the end.`, (m) => `Se o contrato for cumprido, o saldo volta para ${m[1]} no fim.`],
  [/^(.+) cobra solo si faltan dos meses seguidos de alquiler, acreditados por 2 de 3 verificadores( independientes)?\.$/, (m) => `${m[1]} collects only if two months of rent in a row are missed, confirmed by 2 of 3${m[2] ? " independent" : ""} verifiers.`, (m) => `${m[1]} recebe só se faltarem dois meses seguidos de aluguel, comprovados por 2 de 3 verificadores${m[2] ? " independentes" : ""}.`],
  [/^Ni (.+) ni nosotros podemos mover la plata por fuera de estas reglas\.$/, (m) => `Neither ${m[1]} nor we can move the money outside these rules.`, (m) => `Nem ${m[1]} nem nós podemos mover o dinheiro fora destas regras.`],
  [/^Hay dos meses seguidos impagos\. Si están acreditados y no hay disputa, (.+) cobra los 2\.025, una sola vez\.$/, (m) => `Two months in a row are unpaid. If confirmed and undisputed, ${m[1]} collects the 2,025, once.`, (m) => `Há dois meses seguidos sem pagamento. Se comprovados e sem disputa, ${m[1]} recebe os 2.025, uma única vez.`],
  [/^Te llega en (.+) cuando se confirma\.$/, (m) => `It arrives as ${MAP.EN.get(m[1]) ?? m[1]} once confirmed.`, (m) => `Chega em ${MAP.PT.get(m[1]) ?? m[1]} quando for confirmado.`],
  [/^Pago de (\w+)$/, (m) => `${tm(m[1], 1)} payment`, (m) => `Pagamento de ${tm(m[1], 2)}`],
  [/^Al día · (\d+) de (\d+) meses$/, (m) => `Up to date · ${m[1]} of ${m[2]} months`, (m) => `Em dia · ${m[1]} de ${m[2]} meses`],
  [/^mes (\d+) de (\d+)$/, (m) => `month ${m[1]} of ${m[2]}`, (m) => `mês ${m[1]} de ${m[2]}`],
  [/^vence en (\d+) días$/, (m) => `due in ${m[1]} days`, (m) => `vence em ${m[1]} dias`],
  [/^El alquiler de (\w+) vence en (\d+) días\.$/, (m) => `${tm(m[1], 1)} rent is due in ${m[2]} days.`, (m) => `O aluguel de ${tm(m[1], 2)} vence em ${m[2]} dias.`],
  [/^(.+) aceptó la propuesta GAR-0412\.$/, (m) => `${m[1]} accepted proposal GAR-0412.`, (m) => `${m[1]} aceitou a proposta GAR-0412.`],
  [/^(.+) te propone renovar por (\d+) meses\.$/, (m) => `${m[1]} proposes renewing for ${m[2]} months.`, (m) => `${m[1]} propõe renovar por ${m[2]} meses.`],
  [/^(.+) firmó y depositó la garantía\.$/, (m) => `${m[1]} signed and deposited.`, (m) => `${m[1]} assinou e depositou a garantia.`],
  [/^Podés proponer a (.+) la renovación del contrato\.$/, (m) => `You can propose a renewal to ${m[1]}.`, (m) => `Você pode propor a renovação a ${m[1]}.`],
  [/^¿Enviar el informe de (.+)\?$/, (m) => `Send the report for ${m[1]}?`, (m) => `Enviar o relatório de ${m[1]}?`],
  [/^Informe de (.+) enviado a (.+) y (.+)\.$/, (m) => `Report for ${m[1]} sent to ${m[2]} and ${m[3]}.`, (m) => `Relatório de ${m[1]} enviado a ${m[2]} e ${m[3]}.`],
  [/^Al finalizarlo, el saldo guardado vuelve a (.+): 2\.025 tUSD\.$/, (m) => `When it's closed, the held balance returns to ${m[1]}: 2,025 tUSD.`, (m) => `Ao encerrar, o saldo guardado volta para ${m[1]}: 2.025 tUSD.`],
  [/^Propuesta de renovación por (\d+) meses enviada a (.+)\. Maqueta: no se envía nada real\.$/, (m) => `Renewal proposal for ${m[1]} months sent to ${m[2]}. Mockup: nothing real is sent.`, (m) => `Proposta de renovação por ${m[1]} meses enviada a ${m[2]}. Protótipo: nada real é enviado.`],
  [/^en (\d+) inmobiliarias$/, (m) => `across ${m[1]} agencies`, (m) => `em ${m[1]} imobiliárias`],
  [/^([A-ZÁÉÍÓÚ][\wáéíóúñ.]*(?: [A-Z][\w.]*)?) y ([A-ZÁÉÍÓÚ][\wáéíóúñ.]*(?: [A-Z][\w.]*)?)$/, (m) => `${m[1]} and ${m[2]}`, (m) => `${m[1]} e ${m[2]}`],
  [/^¿(Pausar|Reanudar) (.+)\?$/, (m) => `${m[1] === "Pausar" ? "Pause" : "Resume"} ${m[2]}?`, (m) => `${m[1] === "Pausar" ? "Pausar" : "Retomar"} ${m[2]}?`],
  [/^¿Marcar (.+) como resuelto\?$/, (m) => `Mark ${m[1]} as resolved?`, (m) => `Marcar ${m[1]} como resolvida?`],
  [/^(.+) · desde (.+)$/, (m) => `${m[1]} · since ${m[2]}`, (m) => `${m[1]} · desde ${m[2]}`],
  [/^(R-\d+) · (GAR-\d+) · (.+) · lo abrió (.+) · hace (\d+) días?$/, (m) => `${m[1]} · ${m[2]} · ${m[3]} · opened by ${m[4]} · ${m[5]} ${m[5] === "1" ? "day" : "days"} ago`, (m) => `${m[1]} · ${m[2]} · ${m[3]} · aberto por ${m[4]} · há ${m[5]} ${m[5] === "1" ? "dia" : "dias"}`],
  [/^(\d+) (días?)$/, (m) => `${m[1]} ${m[1] === "1" ? "day" : "days"}`, (m) => `${m[1]} ${m[1] === "1" ? "dia" : "dias"}`],
];

const MAP = { EN: new Map(ALL.map((r) => [r[0], r[1]])), PT: new Map(ALL.map((r) => [r[0], r[2]])) };
function tr(es: string, lang: Lang): string | null {
  if (lang === "ES") return null;
  const d = MAP[lang].get(es);
  if (d !== undefined) return d;
  for (const [re, en, pt] of P) {
    const m = es.match(re);
    if (m) return lang === "EN" ? en(m) : pt(m);
  }
  return null;
}

const orig = new WeakMap<Node, string>();
const puesto = new WeakMap<Node, string>();
const ATTR = ["aria-label", "title", "placeholder"];
const origAttr = new WeakMap<Element, Record<string, string>>();
let lang: Lang = getLang();
let obs: MutationObserver | null = null;

function texto(n: Node) {
  const v = n.nodeValue ?? "";
  if (puesto.get(n) !== v) orig.set(n, v); // React lo cambió: ese es el nuevo original
  const o = orig.get(n) ?? v;
  const k = o.trim();
  if (!k) return;
  const t = tr(k, lang);
  const nuevo = t === null ? o : o.replace(k, t);
  if (nuevo !== v) n.nodeValue = nuevo;
  puesto.set(n, nuevo);
}
function attrs(e: Element) {
  let o = origAttr.get(e);
  for (const a of ATTR) {
    const v = e.getAttribute(a);
    if (v == null) continue;
    if (!o) { o = {}; origAttr.set(e, o); }
    const marca = `data-t-${a}`;
    if (e.getAttribute(marca) !== v || o[a] === undefined) o[a] = v;
    const t = tr(o[a].trim(), lang) ?? o[a];
    if (t !== v) e.setAttribute(a, t);
    e.setAttribute(marca, t);
  }
}
function recorrer(root: Node) {
  if (root.nodeType === 3) return texto(root);
  if (root.nodeType !== 1) return;
  const el = root as Element;
  if (el.closest("script,style,[data-no-t]")) return;
  attrs(el);
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null;
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) texto(n);
    else if (!(n as Element).closest("script,style,[data-no-t]")) attrs(n as Element);
  }
}
export function setLang(l: Lang) {
  lang = l;
  localStorage.setItem(KEY, l);
  document.documentElement.lang = l.toLowerCase();
  obs?.disconnect();
  recorrer(document.body);
  arrancar();
}
function arrancar() {
  obs = new MutationObserver((ms) => {
    obs?.disconnect();
    try {
      for (const m of ms) {
        if (m.type === "characterData") texto(m.target);
        else if (m.type === "attributes") attrs(m.target as Element);
        else m.addedNodes.forEach(recorrer);
      }
    } catch (err) {
      console.warn("idioma:", err);
    }
    obs?.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
  });
  obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR });
}
export function iniciarIdioma() {
  if (obs) return;
  document.documentElement.lang = lang.toLowerCase();
  recorrer(document.body);
  arrancar();
}
