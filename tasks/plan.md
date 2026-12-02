# Implementation Plan: Agendamento do Salão — V1

Source spec: [SPEC.md](../SPEC.md) · Tarefas detalhadas: [todo.md](todo.md) · Status: aprovado em 2026-12-01

## Overview

Construir em fatias verticais: primeiro a regra que não pode falhar (não vender o mesmo horário duas vezes), depois o fluxo do cliente, o pagamento, o cancelamento e o painel. O site roda com um Mercado Pago simulado até existirem credenciais de teste.

## O que foi verificado (2026-12-01)

| Tema | Resultado | Fonte |
|---|---|---|
| Validade do Pix | `date_of_expiration` na preferência vale para offline e **Pix** | [1] |
| Mínimo de 30 min | Consta para o Pix do Checkout API; **não confirmado** para o Checkout Pro | [2] |
| Compensação | Até **2h úteis**; a página recomenda 3 dias de prazo para pagamentos offline | [1] |
| Pago após vencer | O Mercado Pago informa que estorna ao pagador | [1] |
| Cartão em análise | `binary_mode: true` rejeita pendentes e em análise; efeito no Pix **não documentado** | [3] |
| Boleto e parcelas | `excluded_payment_types: ticket` e limite `installments` | [4] |
| Reembolso | Até 180 dias da aprovação; **sem saldo na conta, é rejeitado**. Tarifas: não confirmado | [5] |
| Webhook | Responder 200/201 em até 22s; novas tentativas se falhar | [6] |
| Assinatura | O SDK 3.6.2 traz `WebhookSignatureValidator` (HMAC-SHA256, tempo constante, tolerância) | código do SDK |
| Idempotência | O SDK envia `X-Idempotency-Key` e aceita chave nossa | código do SDK |
| Teste de Pix | Aprovação no Checkout Pro **não confirmada**; pode ficar pendente | [7] |
| API | Há Checkout Pro via Preferences e via Orders; não vi aviso de descontinuação do Preferences, mas não confirmei qual é recomendado | [1][5] |
| Hostinger | Aceita Next.js em todos os planos web e cloud; Node 18, 20, 22 e 24 | [8] |
| Cron na Hostinger | Intervalo mínimo **não documentado**; horário em UTC | [9] |
| CDC art. 49 | 7 dias a partir da contratação ou do recebimento; devolução imediata e corrigida | [10] |

[1] https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/expiration-date
[2] https://www.mercadopago.com.br/developers/pt/docs/checkout-api/integration-configuration/integrate-with-pix
[3] https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/binary-mode
[4] https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/additional-settings/payment-methods
[5] https://www.mercadopago.com.br/developers/pt/docs/checkout-pro/additional-settings/refunds-and-cancellations
[6] https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks
[7] https://www.mercadopago.com.br/developers/pt/docs/checkout-pro-preferences/integration-test/test-purchases
[8] https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/
[9] https://www.hostinger.com/support/1583465-how-to-set-up-a-cron-job-at-hostinger/
[10] https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm

## Architecture Decisions

- **Node 24**, não o 26 desta máquina: é a maior versão que a Hostinger lista.
- **Versões fixas:** Next 16.4.6, React 19.3.1, Zod 4.6.7, Tailwind 4.3.5, Vitest 5.1.2, Playwright 1.65.1, axe 4.14.1, mercadopago 3.6.2, nodemailer 10.6.2, @node-rs/argon2 2.2.2, Luxon 3.7.2. TypeScript 6.0.3 (o typescript-eslint exige abaixo de 6.1) e ESLint 10.16.0. Adicionados por necessidade: tsx (roda o seed e o script) e @tailwindcss/postcss.
- **Prisma 7.10.1**, cliente e CLI iguais: a etiqueta `latest` da CLI hoje aponta para 8.0.0-rc, uma versão candidata.
- **Checkout Pro via Preferences**, atrás de uma interface `PaymentGateway`. Se a Tarefa 3 mostrar que Orders atende melhor, só o adaptador muda.
- **Pix e cartão com prazos conciliados:** `date_of_expiration` igual ao fim da reserva. Como a compensação pode demorar, o caminho de pagamento tardio é parte do fluxo, não exceção.
- **Reserva no banco:** chave única por bloco de 15 min. Blocos inseridos em ordem, com nova tentativa em deadlock.
- **Webhook apenas sinaliza:** valida a assinatura, grava o evento e responde; o processamento consulta a API. A tarefa periódica reconcilia o que se perder.
- **Efeitos externos por fila no banco** (reembolso e e-mail): gravados na mesma transação da mudança de estado e executados por `npm run jobs`, com chave de idempotência.
- **Disponibilidade não depende do cron:** reserva vencida é ignorada na consulta e removida na nova reserva.
- **Antes de reembolsar pagamento tardio**, consultar o estado atual: o Mercado Pago pode já ter estornado.

## Dependency Graph

```
1 base ─→ 2 banco ─→ 5 reserva ─┬→ 7 reservar na tela ─→ 8-12 pagamento ─→ 13-16 e-mail, cancelar, remarcar
          │                     │                                          │
1 ─→ 4 disponibilidade ─→ 6 ────┘                                          │
1 ─→ 3 prova do Mercado Pago (precisa de credenciais) ─→ 9                 │
2 ─→ 17 login ─→ 18-21 painel ─────────────────────────────────────────────┴→ 22-24 fechamento
```

## Task List

- **Fase 1, Base e risco:** 1 base · 2 banco · 3 prova do Mercado Pago · 4 disponibilidade · 5 reserva sem duplicidade
- **Fase 2, Agendar:** 6 escolher serviço e horário · 7 dados e reserva
- **Fase 3, Pagar:** 8 máquina de estados · 9 adaptador · 10 iniciar pagamento · 11 webhook · 12 confirmar, expirar e tratar atraso
- **Fase 4, Depois de pagar:** 13 fila e e-mail · 14 página do agendamento · 15 cancelar e reembolsar · 16 remarcar
- **Fase 5, Painel:** 17 login · 18 serviços · 19 profissionais e expediente · 20 bloqueios · 21 agenda e ações
- **Fase 6, Fechamento:** 22 reconciliação e lembretes · 23 segurança e acessibilidade · 24 desempenho e publicação

Há um checkpoint com sua revisão ao fim de cada fase.

## Parallelization

- **Pode:** 3 com 4; 18 a 20 com a fase 4, após 2 e 17.
- **Não pode:** qualquer par que crie migração; 10, 11 e 12.

## Risks and Mitigations

| Risco | Impacto | Mitigação |
|---|---|---|
| Dupla venda do horário | Alto | Chave única no banco; teste com 50 tentativas (Tarefa 5) |
| Pix compensa após 30 min | Alto | Caminho de pagamento tardio; se for comum no teste, levar a você a opção de reserva maior |
| `binary_mode` afeta o Pix | Alto | Tarefa 3, antes de construir o pagamento |
| Pix não aprovável em teste | Médio | Critério 11 pode exigir um Pix real de valor baixo, feito por você |
| Reembolso sem saldo | Alto | Novas tentativas e alerta no painel; salão mantém saldo |
| Reembolso em dobro | Alto | Chave de idempotência e consulta prévia do estado |
| Cron não roda a cada minuto | Médio | Disponibilidade independe dele; testar na conta antes da Tarefa 24 |
| CDC art. 49 × regra de 24h | Alto | Orientação jurídica antes de publicar; regra isolada em uma função |
| CLI do Prisma com alerta alto (effect, ReDoS) | Baixo a médio | Ferramenta de build e migração; acompanhar correção, sem forçar downgrade |

## Open Questions

1. Credenciais de **teste** do Mercado Pago: bloqueiam só a Tarefa 3 e o critério 11. Você as grava no `.env`; não envie no chat.
2. Parcelamento: assumo **1x** até você decidir.
3. Hospedagem: assumo Hostinger; o plano da conta não foi consultado. Bloqueia a Tarefa 24.
4. Dados do salão: uso dados fictícios até recebê-los.
5. Parecer jurídico e prazo de guarda de dados (LGPD): bloqueiam a publicação.

## Desvios registrados na Fase 3

- A página de retorno é `/reserva/[id]`, que já mostrava a reserva; `/pagamento/retorno` não foi criada.
- O adaptador usa `fetch` nos endereços oficiais; do SDK, só o validador de assinatura.
- O webhook exige `data.id` e `x-request-id`, que o SDK trata como opcionais, e aceita diferença de até 10 min.
  Se o Mercado Pago reenviar notificações antigas com o mesmo horário, elas serão recusadas: a reconciliação (Tarefa 22) cobre esse caso.
- Reembolso e e-mail ficam na fila; quem os executa são as Tarefas 13 e 15.
- Tabela `Alert` criada para divergências; aparece no painel na Tarefa 21.

## Desvios registrados na Fase 4

- O token fica em tabela própria (`ManageToken`): cada envio cria um link novo e os anteriores continuam valendo, pois uma mensagem dada como falha pode ter chegado.
- `Referrer-Policy` é `same-origin`, e não `no-referrer`: este fazia o Next recusar formulários sem JavaScript.
- Remarcar mantém o mesmo profissional.
- E-mail desiste após 10 tentativas (alerta na 5ª); reembolso nunca desiste (alerta na 1ª falha).
- Cada cancelamento, remarcação e reembolso por atraso também gera e-mail.
- Em aberto para a Tarefa 22: limitar tentativas de notificações sobre pagamento inexistente.

## Desvios registrados na Fase 5

- Os formulários de cadastro do painel precisam de JavaScript para mostrar erros sem perder o que foi digitado; o site do cliente continua funcionando sem ele.
- Login: 5 tentativas por e-mail no mesmo endereço, 20 por endereço e 50 por e-mail somando todos os endereços, a cada 15 min. Para bloquear o acesso de quem sabe a senha, um atacante precisa de ao menos 10 endereços (revisão de segurança de 2026-12-02).
- O endereço do visitante é o último de `X-Forwarded-For`: conferir na hospedagem real (Tarefa 24).
- Alerta "resolvido" apenas some da lista; não altera pagamento nem agendamento.
- Sessões e tentativas antigas não são apagadas: incluir limpeza na Tarefa 22.

## Fase 6 (2026-12-02)

Feito: Tarefas 22 e 23, e a parte local da 24.

| Critério | Resultado medido |
|---|---|
| 10. LCP < 2,5 s no celular | 0,6 a 0,8 s em 3 medições do Lighthouse 13.6 (celular simulado), acessibilidade 100 |
| 10. Consulta p95 < 500 ms | 219 a 242 ms em 3 rodadas de 400 consultas, com 10 profissionais e 4200 agendamentos. Antes da otimização: 710 ms |
| 11. Pix e cartão reais | **Não feito**: depende da Tarefa 3 e de autorização |

Desvios e decisões:
- Limite de reservas: 5 por e-mail e 20 por endereço, a cada hora.
- Política de segurança (CSP) com nonce por requisição: todas as páginas passam a ser montadas por requisição.
- `docker/init.sql` foi para dentro do `docker-compose.yml`, para o contêiner não depender da pasta do projeto.
- O projeto fica no Google Drive; os testes rodam em uma cópia local, para não sincronizar `node_modules`.
- A Tarefa 24 só termina no servidor real: cron, `X-Forwarded-For`, critério 11 e backup testado. Ver `docs/deploy.md`.
