# Spec: Agendamento do Salão — V1

Status: aprovada em 2026-12-01 · plano em tasks/plan.md

## Objective

Site em que o cliente de **um** salão de beleza escolhe o serviço, o profissional e o horário, paga 100% adiantado e recebe a confirmação por e-mail. O salão administra tudo em um painel.

**Por quê:** reduzir faltas e o trabalho de marcar horário por mensagem.

**Usuários:** cliente (sem conta, em geral no celular) e administração do salão (com login).

### Decisões tomadas

| Tema | Decisão |
|---|---|
| Pagamento | Mercado Pago, página de pagamento hospedada: Pix e cartão |
| Valor | 100% adiantado |
| Cancelamento | Reembolso integral até 24h antes; depois disso, sem reembolso, mas com uma remarcação |
| Equipe | Vários profissionais; o cliente escolhe um ou "qualquer profissional" |
| Identificação | Sem conta: nome, celular e e-mail |

### Suposições (corrija o que estiver errado)

1. Um salão, uma unidade, fuso `America/Sao_Paulo`, textos em português e preços em reais.
2. Cada agendamento tem um serviço. Para dois serviços, o cliente faz dois agendamentos.
3. Preço e duração são do serviço, iguais para todos os profissionais.
4. Horários oferecidos de 15 em 15 minutos, com antecedência mínima de 2h e máxima de 60 dias.
5. Só a administração entra no painel; profissionais não têm login na V1.
6. Boleto e outros meios de compensação demorada ficam desativados.

### Histórias e critérios de aceite

**H1. Escolher o serviço**
- Lista os serviços ativos por categoria, com nome, descrição, duração e preço.
- Serviço inativo, ou sem profissional ativo, não aparece.

**H2. Escolher profissional e horário**
- Mostra só profissionais que fazem o serviço, mais "qualquer profissional".
- Um horário só aparece se a duração inteira couber no expediente, sem tocar em bloqueio, reserva ou agendamento.
- Em "qualquer profissional", o sistema escolhe quem tem menos agendamentos no dia; em empate, o de menor id.

**H3. Informar os dados**
- Nome, celular com DDD e e-mail, validados no servidor.
- Antes de pagar, o cliente vê o resumo e aceita a política de cancelamento. O aceite é gravado com data e versão do texto.

**H4. Pagar**
- Ao continuar, o horário fica reservado por 30 minutos e o cliente vai para o Mercado Pago.
- O agendamento só é confirmado após o servidor **consultar o pagamento na API**. O retorno do navegador nunca confirma.
- Valor, moeda e referência são conferidos com o agendamento. Divergência não confirma e gera alerta no painel.
- Sem pagamento em 30 minutos, o horário é liberado.
- Pagamento aprovado após a expiração: confirma se o horário ainda estiver livre; senão, reembolsa integralmente e avisa o cliente.

**H5. Receber a confirmação**
- E-mail com serviço, profissional, data, valor, endereço e link seguro de gestão.
- Lembrete por e-mail 24h antes, para agendamentos feitos com mais de 24h de antecedência.
- Falha de e-mail não desfaz o agendamento; há novas tentativas e o erro aparece no painel.

**H6. Cancelar ou remarcar pelo link**
- Com 24h ou mais de antecedência: cancela com reembolso integral ou remarca (mesmo serviço e mesmo preço).
- Com menos de 24h: o cliente é avisado de que não há reembolso antes de confirmar o cancelamento, e pode remarcar uma única vez, avisado antes de confirmar.
- Depois de uma remarcação com menos de 24h, o novo horário não pode ser remarcado de novo nem cancelado com reembolso pelo cliente (fecha o atalho "remarcar para longe e cancelar com reembolso"). Se o salão cancelar, o reembolso continua integral.
- Exatamente 24h antes conta como dentro do prazo.
- Ao remarcar, o horário antigo só é liberado quando o novo estiver garantido.

**H7. Administrar o salão**
- Login com e-mail e senha.
- Cadastro de categorias, serviços, profissionais, quem faz o quê, expediente semanal, bloqueios e folgas.
- Agenda por dia e por profissional, com dados do cliente e situação do pagamento.
- Cancelamento pelo salão reembolsa 100%, a qualquer momento, e avisa o cliente.
- Marcar como "concluído" ou "não compareceu" (sem reembolso).
- Bloqueio sobre horário já agendado é recusado, com a lista de conflitos.
- Reembolsos com falha e pagamentos divergentes aparecem em destaque.

### Estados

Agendamento:

```
reservado ──pago──→ confirmado ──→ concluído | não_compareceu
   │                    └────────→ cancelado
   └──30 min──→ expirado ──pago tarde, horário livre──→ confirmado
```

Pagamento (separado): `pendente → aprovado → reembolso_pendente → reembolsado | reembolso_falhou`, ou `pendente → recusado`.

### Regra crítica: nunca vender o mesmo horário duas vezes

Cada agendamento ocupa uma linha por bloco de 15 minutos, com chave única `(profissional_id, inicio_bloco)`. Todas são gravadas em uma transação; se uma colidir, nada é gravado. A garantia fica no banco, não só no código. Reserva expirada é apagada por tarefa periódica e também na hora da nova tentativa.

## Tech Stack

- TypeScript (modo estrito), Next.js (App Router) e React
- MySQL com Prisma: escolhido para caber também em hospedagem compartilhada com Node.js
- Zod (validação), Tailwind CSS
- Vitest (unidade e integração), Playwright com axe (ponta a ponta e acessibilidade)
- Mercado Pago (SDK oficial, Node) e e-mail por SMTP
- Node.js LTS. As versões exatas serão conferidas na documentação oficial e fixadas na fase de Plano.

## Commands

Scripts que o projeto deverá oferecer:

```
Dev:            npm run dev
Build:          npm run build
Lint:           npm run lint
Tipos:          npm run typecheck
Testes:         npm test
Integração:     npm run test:integration
Ponta a ponta:  npm run test:e2e
Migrar (dev):   npx prisma migrate dev
Migrar (prod):  npx prisma migrate deploy
Dados de teste: npx prisma db seed
Tarefas:        npm run jobs
```

`npm run jobs` roda a cada minuto: expira reservas, reprocessa reembolsos e e-mails, envia lembretes e reconcilia pagamentos pendentes.

## Project Structure

```
prisma/              → esquema, migrações e dados de teste
src/app/(site)/      → fluxo público de agendamento
src/app/admin/       → painel
src/app/api/         → webhook do Mercado Pago
src/domain/          → regras puras: disponibilidade, estados, política de 24h
src/services/        → casos de uso com transações
src/integrations/    → Mercado Pago e e-mail
src/jobs/            → tarefas periódicas
tests/integration/   → testes com MySQL real
e2e/                 → Playwright
```

## Code Style

- Código em inglês; textos da interface em português.
- Dinheiro em centavos inteiros. Datas em UTC no banco, exibidas em `America/Sao_Paulo`.
- Regras em `src/domain` não acessam banco, rede nem relógio: recebem `now` por parâmetro.

```ts
const REFUND_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isRefundable(startsAt: Date, now: Date): boolean {
  return startsAt.getTime() - now.getTime() >= REFUND_WINDOW_MS;
}
```

## Testing Strategy

| Nível | O que cobre |
|---|---|
| Unidade (Vitest) | Disponibilidade, estados, limite de 24h, escolha de profissional. Cobertura ≥ 90% em `src/domain` |
| Integração (MySQL real) | Concorrência, expiração, webhook repetido e fora de ordem, pagamento tardio, reembolso |
| Ponta a ponta (Playwright) | Agendar, cancelar, remarcar e painel, com Mercado Pago simulado |
| Manual | Pix e cartão no ambiente de teste do Mercado Pago, antes de publicar |

Regras de negócio são escritas com o teste antes do código.

## Boundaries

**Always**
- Validar toda entrada no servidor e calcular o preço no servidor.
- Validar a assinatura do webhook e tratar cada notificação de forma idempotente.
- Usar chave de idempotência ao criar pagamento e reembolso.
- Guardar só o hash do token do link (token aleatório de ao menos 128 bits) e o hash da senha (Argon2id).
- Limitar tentativas de login e de criação de reserva por IP e por e-mail.
- Rodar lint, tipos e testes antes de cada commit.

**Ask first**
- Mudar o esquema do banco após a primeira publicação.
- Adicionar dependência fora desta spec.
- Mudar política de cancelamento, valores ou textos legais.
- Publicar, usar credenciais de produção ou fazer qualquer cobrança real.

**Never**
- Receber ou armazenar dados de cartão.
- Gravar segredos no repositório, ou dados pessoais em logs.
- Confirmar agendamento pelo retorno do navegador.
- Remover teste que falha para fazer a suíte passar.

## Success Criteria

1. 50 tentativas simultâneas no mesmo horário e profissional resultam em exatamente 1 reserva.
2. A mesma notificação entregue 10 vezes gera 1 confirmação e 1 e-mail.
3. Reserva não paga volta a ficar disponível em até 31 minutos.
4. Pagamento tardio com horário ocupado gera 1 reembolso integral e nenhum agendamento confirmado.
5. Cancelar a 24h00min00s reembolsa; a 23h59min59s, não. A 23h59min59s o cliente remarca uma vez; depois, não remarca nem recebe reembolso.
6. Alterar preço, serviço ou duração no navegador não muda o que é cobrado.
7. Webhook com assinatura inválida é recusado e não altera nada.
8. Token de um agendamento não dá acesso a outro; páginas do painel exigem login.
9. O fluxo completo funciona em tela de 360 px e só com teclado, sem violações sérias ou críticas no axe.
10. Página inicial com LCP < 2,5 s em celular simulado com 4G (Lighthouse); consulta de horários com p95 < 500 ms, com 10 profissionais e 60 dias de agenda.
11. Um pagamento Pix e um de cartão concluídos e reembolsados no ambiente de teste do Mercado Pago.

## Out of Scope (Deferred)

- WhatsApp e SMS: exigem API, aprovação de modelos e custo por mensagem.
- Conta do cliente e histórico: adiciona etapas antes de agendar.
- Vários serviços no mesmo agendamento: muda o cálculo de horários.
- Login de profissionais e comissões: novas permissões e regras.
- Preço ou duração por profissional: depende da suposição 3.
- Cupons, pacotes, fidelidade, gorjeta e lista de espera: não essenciais ao fluxo.
- Integração com Google Agenda: sincronização traz novos conflitos.
- Nota fiscal automática: depende do município e da contabilidade.
- Várias unidades ou vários salões: muda o modelo de dados.

## Riscos verificados no Plano (resultados em tasks/plan.md)

- **Validade do Pix:** confirmar na documentação do Mercado Pago se o prazo pode coincidir com os 30 minutos da reserva.
- **Pagamento em análise:** confirmar como evitar cartão "em análise" além do prazo sem afetar o Pix.
- **Reembolso:** confirmar prazos, saldo necessário na conta e devolução de tarifas.
- **Hospedagem:** confirmar suporte a Node.js, MySQL e tarefa a cada minuto.

## Open Questions

1. **Direito de arrependimento (bloqueia a publicação):** o art. 49 do CDC prevê 7 dias para contratação a distância. A aplicação a serviço com data marcada precisa de orientação jurídica, pois pode conflitar com a regra de 24h.
2. **Dados do salão:** nome, endereço, logo, cores, serviços, preços, equipe e expediente.
3. **Hospedagem e domínio:** onde publicar? A conta Hostinger conectada é uma opção, ainda não verificada.
4. **Mercado Pago:** o salão já tem conta de vendedor?
5. **Cartão:** aceita parcelamento? Quem paga os juros?
6. **LGPD:** por quanto tempo guardar os dados e qual o contato para pedidos de exclusão?
7. **Feriados:** o salão abre? Na V1, seriam bloqueios cadastrados manualmente.
