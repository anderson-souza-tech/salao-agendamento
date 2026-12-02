---
name: verificar
description: Roda a verificação do projeto (lint, tipos, testes unitários e, quando cabe, integração e ponta a ponta) e resume o resultado. Use antes de cada commit.
disable-model-invocation: true
argument-hint: "[rapido | completo]"
allowed-tools: Bash(npm run lint) Bash(npm run typecheck) Bash(npm test) Bash(npm run test:integration) Bash(npm run test:e2e) Bash(git status *) Bash(git diff *) Bash(docker compose ps *)
---

# Verificar

Argumento recebido: `$ARGUMENTS` (vazio = automático).

## 1. Decidir o alcance

Veja o que mudou com `git status --short` e `git diff --name-only HEAD`.

- `rapido`: só as etapas 2 a 4.
- `completo`: todas as etapas, inclusive integração e ponta a ponta.
- Automático (sem argumento): etapas 2 a 4, mais **integração** se mudou algo em `prisma/`, `src/services/`, `src/jobs/`, `src/integrations/`, `src/app/api/` ou `tests/integration/`. Ponta a ponta só se pedido (`completo`), porque faz build e é lento.

Integração e ponta a ponta precisam do MySQL de `docker compose` (127.0.0.1:3307). Se ele não estiver no ar (`docker compose ps --status running`), não rode essas etapas: registre como **não executada** e diga como subir (`docker compose up -d`). Nunca rode integração e ponta a ponta ao mesmo tempo: usam o mesmo banco.

## 2. Lint

`npm run lint` (zero avisos permitidos).

## 3. Tipos

`npm run typecheck`

## 4. Unitários

`npm test`

## 5. Integração (quando couber)

`npm run test:integration`

## 6. Ponta a ponta (só com `completo`)

`npm run test:e2e`

## Regras

- Rode as etapas em ordem e continue mesmo se uma falhar, para mostrar o quadro inteiro.
- Não corrija nada nem altere arquivos durante a verificação. Ao final, ofereça corrigir.
- Nunca pule, apague ou marque como `skip` um teste que falha.

## Resultado

Responda com uma tabela curta:

| Etapa | Resultado |
|---|---|
| Lint | ✅ / ❌ (n problemas) / ⏭️ não executada (motivo) |
| ... | ... |

Depois, para cada falha: arquivo e linha, a mensagem de erro resumida e a causa provável. Termine com uma linha dizendo se está pronto para commit.
