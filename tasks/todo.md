# Tarefas: Agendamento do Salão — V1

Plano: [plan.md](plan.md) · Spec: [SPEC.md](../SPEC.md)

Vale para todas: teste escrito antes da regra; `npm run lint`, `npm run typecheck` e `npm test` passam ao final. Tamanho: S = 1 a 2 arquivos, M = 3 a 5 (sem contar arquivos gerados). Caminhos são previsões.

## Fase 1: Base e risco

- [x] **1. Projeto base** (M, depende de: nada)
  - Aceite: os comandos `dev`, `build`, `lint`, `typecheck` e `test` da spec funcionam; versões exatas e Node 24 fixados; `.env` fora do git e variáveis validadas na partida.
  - Verificar: `npm run build && npm run lint && npm run typecheck && npm test`
  - Arquivos: `package.json`, `src/env.ts`, `src/app/layout.tsx`, `vitest.config.ts`, `.env.example`
- [x] **2. Banco e dados de teste** (M, depende de: 1)
  - Aceite: esquema com serviços, profissionais, expediente, bloqueios, agendamentos, blocos, pagamentos, fila e eventos; chave única `(profissional_id, inicio_bloco)`; seed com salão fictício.
  - Verificar: `npx prisma migrate dev && npx prisma db seed`
  - Arquivos: `prisma/schema.prisma`, `prisma/seed.ts`, `src/db.ts`, `docker-compose.yml`
- [ ] **3. Prova do Mercado Pago** (S, depende de: 1 e credenciais de teste)
  - Aceite: documentado, com resposta real da API, se o Pix aceita 30 min; se `binary_mode` mantém o Pix; se Pix e cartão podem ser aprovados e reembolsados em teste.
  - Verificar: execução manual do script; resultado em `docs/mercado-pago.md`
  - Arquivos: `scripts/mp-spike.ts`, `docs/mercado-pago.md`
- [x] **4. Cálculo de disponibilidade** (S, depende de: 1)
  - Aceite: respeita expediente, bloqueio, duração, antecedência (2h e 60 dias) e fuso; horário que termina exatamente quando outro começa é válido; "qualquer profissional" segue a regra de desempate.
  - Verificar: `npm test -- src/domain/availability`; cobertura ≥ 90%
  - Arquivos: `src/domain/availability.ts`, `src/domain/availability.test.ts`
- [x] **5. Reserva sem duplicidade** (M, depende de: 2, 4)
  - Aceite: 50 tentativas simultâneas geram exatamente 1 reserva (critério 1); colisão parcial não grava nada; reserva vencida não impede nova reserva.
  - Verificar: `npm run test:integration -- reserve`, repetido 10 vezes
  - Arquivos: `src/services/reserve.ts`, `tests/integration/reserve.test.ts`, `tests/integration/setup.ts`

### Checkpoint 1
- [x] Concorrência comprovada em MySQL real
- [ ] Resultado da Tarefa 3 revisado com você (ou pendência de credenciais registrada)

## Fase 2: Agendar

- [x] **6. Escolher serviço, profissional e horário** (M, depende de: 4, 5)
  - Aceite: lista por categoria só o que pode ser agendado; mostra apenas horários livres; funciona em 360 px e por teclado.
  - Verificar: `npm run test:e2e -- choose`
  - Arquivos: `src/app/(site)/page.tsx`, `src/app/(site)/agendar/[service]/page.tsx`, `src/services/availability.ts`, `e2e/choose.spec.ts`
- [x] **7. Dados do cliente e reserva** (M, depende de: 6)
  - Aceite: valida nome, celular e e-mail no servidor; grava o aceite com data e versão; preço e duração enviados pelo navegador são ignorados (critério 6).
  - Verificar: `npm run test:e2e -- reserve` e `npm run test:integration -- reserve-action`
  - Arquivos: `src/app/(site)/agendar/[service]/dados/page.tsx`, `.../actions.ts`, `src/domain/customer.ts`, `e2e/reserve.spec.ts`

### Checkpoint 2
- [ ] Da página inicial à reserva, no celular; revisão visual com você

## Fase 3: Pagar (Mercado Pago simulado nos testes)

- [x] **8. Máquina de estados** (S, depende de: 1)
  - Aceite: transições da spec, inclusive expirado → confirmado; transição inválida é recusada; `isRefundable` aceita 24h00min00s e recusa 23h59min59s (critério 5).
  - Verificar: `npm test -- src/domain/booking`
  - Arquivos: `src/domain/booking.ts`, `src/domain/booking.test.ts`
- [x] **9. Adaptador de pagamento** (M, depende de: 1; ajustes finais após 3)
  - Aceite: interface `PaymentGateway` com criar, consultar e reembolsar; versão simulada passa no mesmo teste de contrato; boleto excluído, 1x, expiração e chave de idempotência enviados.
  - Verificar: `npm test -- src/integrations/payments`
  - Arquivos: `src/integrations/payments/{types,mercadopago,fake,contract.test}.ts`
- [x] **10. Iniciar pagamento** (M, depende de: 7, 8, 9)
  - Aceite: cria a preferência com o valor do banco e redireciona; clique duplo não cria duas; a página de retorno só mostra o estado, nunca confirma.
  - Verificar: `npm run test:e2e -- pay`
  - Arquivos: `src/services/startPayment.ts`, `src/app/(site)/pagamento/retorno/page.tsx`, `tests/integration/startPayment.test.ts`, `e2e/pay.spec.ts`
- [x] **11. Webhook** (M, depende de: 9)
  - Aceite: assinatura inválida ou fora da tolerância recebe 401 e não grava nada (critério 7); válida grava o evento uma vez e responde; repetição é inofensiva.
  - Verificar: `npm run test:integration -- webhook`
  - Arquivos: `src/app/api/webhooks/mercadopago/route.ts`, `src/services/recordEvent.ts`, `tests/integration/webhook.test.ts`
- [x] **12. Confirmar, expirar e tratar atraso** (M, depende de: 10, 11)
  - Aceite: 10 entregas geram 1 confirmação (critério 2); valor, moeda ou referência divergente não confirma e alerta; pagamento tardio confirma se livre ou enfileira 1 reembolso, consultando antes se já foi estornado (critério 4); expiração libera em até 31 min (critério 3).
  - Verificar: `npm run test:integration -- settle`
  - Arquivos: `src/services/settlePayment.ts`, `src/jobs/expire.ts`, `src/jobs/run.ts`, `tests/integration/settle.test.ts`

### Checkpoint 3
- [ ] Critérios 1 a 7 passam com o simulador; revisão com você

## Fase 4: Depois de pagar

- [x] **13. Fila e e-mail de confirmação** (M, depende de: 12)
  - Aceite: 1 e-mail por confirmação, mesmo com repetição; falha tenta de novo e não desfaz o agendamento; link com token aleatório, só o hash no banco.
  - Verificar: `npm run test:integration -- outbox`
  - Arquivos: `src/jobs/outbox.ts`, `src/integrations/email.ts`, `src/domain/token.ts`, `tests/integration/outbox.test.ts`
- [x] **14. Página do agendamento** (S, depende de: 13)
  - Aceite: o token abre só o próprio agendamento (critério 8); token inválido responde 404 sem revelar dados; página fora de buscadores e sem vazar o link por referência.
  - Verificar: `npm run test:e2e -- manage`
  - Arquivos: `src/app/(site)/agendamento/[token]/page.tsx`, `e2e/manage.spec.ts`
- [x] **15. Cancelar e reembolsar** (M, depende de: 8, 14)
  - Aceite: com 24h ou mais, cancela, libera o horário e enfileira 1 reembolso; com menos, avisa antes e não reembolsa; falha de reembolso (ex.: sem saldo) tenta de novo e fica visível.
  - Verificar: `npm run test:integration -- cancel`
  - Arquivos: `src/services/cancel.ts`, `src/jobs/refunds.ts`, `.../agendamento/[token]/actions.ts`, `tests/integration/cancel.test.ts`
- [x] **16. Remarcar** (M, depende de: 5, 14)
  - Aceite: novo horário garantido antes de liberar o antigo, na mesma transação; recusado com menos de 24h; permite sobreposição com o próprio horário antigo.
  - Verificar: `npm run test:integration -- reschedule`
  - Arquivos: `src/services/reschedule.ts`, `.../agendamento/[token]/remarcar/page.tsx`, `tests/integration/reschedule.test.ts`

### Checkpoint 4
- [x] Agendar, pagar, receber e-mail, remarcar e cancelar de ponta a ponta

## Fase 5: Painel

- [x] **17. Login** (M, depende de: 2)
  - Aceite: senha com Argon2id; sessão em cookie seguro, HttpOnly e SameSite; limite de tentativas; toda página e ação do painel exige login.
  - Verificar: `npm run test:integration -- auth`
  - Arquivos: `src/services/auth.ts`, `src/app/admin/login/page.tsx`, `src/app/admin/layout.tsx`, `scripts/create-admin.ts`, `tests/integration/auth.test.ts`
- [x] **18. Categorias e serviços** (M, depende de: 17)
  - Aceite: criar, editar e desativar; mudança de preço não altera agendamento existente; inativo some do site.
  - Verificar: `npm run test:e2e -- admin-services`
  - Arquivos: `src/app/admin/servicos/{page,actions}.ts(x)`, `src/services/catalog.ts`, `e2e/admin-services.spec.ts`
- [x] **19. Profissionais e expediente** (M, depende de: 18)
  - Aceite: define quem faz o quê e o expediente semanal com intervalos; mudança reflete na disponibilidade; agendamentos existentes são preservados.
  - Verificar: `npm run test:e2e -- admin-staff`
  - Arquivos: `src/app/admin/profissionais/{page,actions}.ts(x)`, `src/services/staff.ts`, `e2e/admin-staff.spec.ts`
- [x] **20. Bloqueios e folgas** (M, depende de: 19)
  - Aceite: bloqueio remove horários; conflito é recusado com a lista; bloqueio e reserva simultâneos nunca coexistem.
  - Verificar: `npm run test:integration -- block`
  - Arquivos: `src/app/admin/bloqueios/{page,actions}.ts(x)`, `src/services/block.ts`, `tests/integration/block.test.ts`
- [x] **21. Agenda e ações** (M, depende de: 15, 17)
  - Aceite: dia por profissional, com cliente e pagamento; cancelamento pelo salão reembolsa 100% e avisa; marca concluído ou não compareceu e destaca falhas e divergências.
  - Verificar: `npm run test:e2e -- admin-agenda`
  - Arquivos: `src/app/admin/agenda/{page,actions}.ts(x)`, `src/services/adminBooking.ts`, `e2e/admin-agenda.spec.ts`

### Checkpoint 5
- [ ] Salão opera sem ajuda técnica; revisão com você

## Fase 6: Fechamento

- [x] **22. Reconciliação e lembretes** (M, depende de: 12, 13)
  - Aceite: webhook perdido é recuperado; lembrete de 24h enviado uma vez e só quando cabível; duas execuções simultâneas não duplicam efeitos.
  - Verificar: `npm run test:integration -- jobs`
  - Arquivos: `src/jobs/reconcile.ts`, `src/jobs/reminders.ts`, `tests/integration/jobs.test.ts`
- [x] **23. Segurança e acessibilidade** (M, depende de: 16, 21)
  - Aceite: limite por IP e e-mail na reserva; cabeçalhos de segurança e logs sem dados pessoais; critérios 8 e 9 passam, sem violação séria ou crítica no axe.
  - Verificar: `npm run test:e2e` e `npm audit`
  - Arquivos: `src/services/rateLimit.ts`, `next.config.ts`, `src/log.ts`, `e2e/a11y.spec.ts`
- [ ] **24. Desempenho e preparação para publicar** (parte local feita; falta o ambiente real) (M, depende de: 22, 23)
  - Aceite: critério 10 medido; guia de publicação, backup e retorno; cron e critério 11 testados no ambiente real **com sua autorização**.
  - Verificar: Lighthouse, teste de carga da consulta e roteiro manual
  - Arquivos: `scripts/load-availability.ts`, `docs/deploy.md`, `src/app/(site)/privacidade/page.tsx`, `src/app/(site)/politica/page.tsx`

### Checkpoint final
- [ ] Critérios 1 a 11 atendidos, ou exceção aprovada por você
- [ ] Parecer jurídico, prazo de guarda de dados e dados reais do salão recebidos
- [ ] Publicação autorizada por você
