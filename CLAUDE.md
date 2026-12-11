# Agendamento do Salão

Site de agendamento de um salão de beleza: o cliente escolhe serviço, profissional e horário, paga 100% adiantado pelo Mercado Pago e recebe confirmação por e-mail. A administração usa um painel com login.

- Requisitos, regras e critérios de aceite: [SPEC.md](SPEC.md). Ela manda; em caso de dúvida, consulte-a.
- Plano e andamento das tarefas: [tasks/plan.md](tasks/plan.md) e [tasks/todo.md](tasks/todo.md).
- Mercado Pago: [docs/mercado-pago.md](docs/mercado-pago.md). Publicação: [docs/deploy.md](docs/deploy.md) e, com Docker, [docs/docker.md](docs/docker.md).

## Stack

Next.js 16 (App Router) + React 19, TypeScript estrito, Tailwind 4, Prisma 7 com MySQL 8 (adaptador MariaDB), Zod 4, Luxon, Nodemailer, Mercado Pago SDK. Node 24+. As versões são recentes: antes de usar uma API de memória, consulte a documentação atual pelo MCP **context7** (configurado em `.mcp.json`).

## Ambiente local

```bash
docker compose up -d          # MySQL em 127.0.0.1:3307 (bancos salao, salao_test, salao_shadow)
cp .env.example .env          # PAYMENTS_MODE=fake e MAIL_MODE=file por padrão
npm ci                        # roda prisma generate
npx prisma migrate dev
npx prisma db seed
npm run dev
```

## Comandos

| Para | Comando |
|---|---|
| Verificação completa | `/verificar` (skill do projeto) |
| Lint (zero avisos) | `npm run lint` |
| Tipos | `npm run typecheck` |
| Unitários (`src/**/*.test.ts`) | `npm test` |
| Integração (MySQL real) | `npm run test:integration` |
| Ponta a ponta (Playwright) | `npm run test:e2e` |
| Tarefas periódicas | `npm run jobs` |

Testes de integração e ponta a ponta usam o **mesmo** banco `salao_test` e apagam as tabelas: nunca rode os dois ao mesmo tempo. O e2e faz `npm run build` antes, então é lento; rode-o quando mexer em telas ou fluxos.

## Estrutura

```
prisma/              esquema, migrações e seed
src/app/(site)/      fluxo público de agendamento
src/app/admin/       painel
src/app/api/         webhook do Mercado Pago
src/domain/          regras puras (sem banco, rede ou relógio)
src/services/        casos de uso com transações
src/integrations/    Mercado Pago e e-mail
src/jobs/            tarefas periódicas (npm run jobs, a cada minuto)
src/content/         textos da interface, e-mails e política
src/generated/       client do Prisma (gerado, não editar)
tests/integration/   testes com MySQL real
e2e/                 Playwright + axe, tela de 360 px
```

## Convenções

- Código e identificadores em inglês; textos da interface, e-mails e comentários em português.
- Dinheiro em centavos inteiros. Datas em UTC no banco, exibidas em `America/Sao_Paulo`.
- `src/domain` não acessa banco, rede nem relógio: recebe `now` por parâmetro. Cobertura mínima de 90% nessa pasta.
- Regra de negócio nova: teste primeiro, depois o código.
- Transações passam por `inTransaction` (`src/services/transaction.ts`), que repete em caso de deadlock.
- Horários em blocos de 15 min. **Nunca vender o mesmo horário duas vezes:** cada agendamento grava uma linha por bloco em `BookingBlock` com chave `(professionalId, startsAt)`, tudo na mesma transação. A garantia fica no banco; não a contorne no código.

## Limites

**Sempre**
- Validar toda entrada no servidor e calcular o preço no servidor.
- Validar a assinatura do webhook e processar cada notificação de forma idempotente.
- Usar chave de idempotência ao criar pagamento e reembolso.
- Guardar só hash de token (≥ 128 bits) e de senha (Argon2id).
- Rodar `/verificar` (lint, tipos e testes) antes de cada commit.
- Pedir revisão ao subagente **security-reviewer** antes de commit ou PR que toque em pagamento, webhook, reembolso, painel, tokens, limite de tentativas, `prisma/` ou `src/proxy.ts`, e antes de publicar.

**Perguntar antes**
- Mudar o esquema do banco depois da primeira publicação.
- Adicionar dependência que não está na SPEC.
- Mudar política de cancelamento, valores ou textos legais.
- Publicar, usar credenciais de produção ou fazer cobrança real.

**Nunca**
- Receber ou armazenar dados de cartão.
- Gravar segredos no repositório ou dados pessoais em logs.
- Confirmar agendamento pelo retorno do navegador (só pelo webhook ou pela reconciliação).
- Remover ou pular teste que falha para a suíte passar.

## Hooks deste projeto (`.claude/settings.json`)

- Depois de editar `.ts`, `.tsx`, `.js` ou `.mjs`, o ESLint roda no arquivo; avisos aparecem como erro para corrigir.
- Edições são bloqueadas em `.env*` (exceto os `.example`), `package-lock.json`, `src/generated/` e migrações já existentes em `prisma/migrations/`. Para mudar o banco, crie uma migração nova com `npx prisma migrate dev`.
