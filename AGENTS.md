# AGENTS.md: instruções para agentes de IA (Claude e Codex)

Este arquivo vale para qualquer agente que trabalhe neste repositório: Claude (Claude Code) e
ChatGPT/Codex. O Codex lê `AGENTS.md` automaticamente. O fluxo completo está em
[docs/COLABORACAO-IA.md](docs/COLABORACAO-IA.md) e o contexto do projeto em
[docs/contexto/](docs/contexto/). Requisitos e critérios de aceite: [SPEC.md](SPEC.md), que manda
em caso de dúvida.

## Projeto

Agendamento de salão de beleza: o cliente escolhe serviço, profissional e horário e paga
adiantado pelo Mercado Pago; a administração usa um painel com login. Next.js + React,
TypeScript estrito, Prisma com MySQL/MariaDB, Nodemailer. Repositório **público**.

## Regras obrigatórias

1. **Idioma:** escreva commits, PRs, comentários e documentação em português brasileiro
   (código e identificadores em inglês, conforme convenção do projeto).
2. **Um implementa, o outro revisa.** Quem abriu o PR não aprova o próprio PR. O outro agente
   revisa e registra a revisão no PR.
3. **Um agente por item.** Antes de começar, confira as labels do PR ou da issue:
   `claude` = o Claude está implementando; `codex` = o Codex está implementando.
   Se o item já tem a label do outro agente, não trabalhe nele: comente e aguarde o Anderson.
   Ao abrir o PR, coloque a sua label e `needs-cross-review`.
4. **O CI decide.** Este repositório ainda **não tem GitHub Actions**. Até existir, cole no PR a
   saída de `npm run lint`, `npm run typecheck`, `npm test` e `npm run test:integration` (e
   `npm run test:e2e` quando mexer em telas), com o SHA testado. O revisor reexecuta.
   Nunca remova ou pule teste que falha para a suíte passar.
5. **Merge ≠ deploy ≠ aceite.** Merge só registra o código. Publicação e aceite são etapas
   separadas, com evidência em `docs/validacoes/`.
6. **Produção só com autorização do Anderson**, plano de rollback e backup com restauração
   testada. Pergunte antes de mudar o schema depois da primeira publicação, adicionar
   dependência fora da SPEC ou mudar política de cancelamento, valores e textos legais.
7. **Dados e integrações:** use só dados fictícios. Pagamentos em `PAYMENTS_MODE=fake` ou sandbox
   e e-mail em `MAIL_MODE=file` ou destino de teste. Nenhuma cobrança real nem e-mail real sem
   autorização.
8. **Segredos:** nunca versione `.env`, credenciais do Mercado Pago, senhas ou tokens. Não grave
   dados pessoais em logs. Não publique hosts, portas ou caminhos de servidor.
9. **Evidência:** separe no PR o que foi confirmado, o que é hipótese e o que não foi verificado.
   Não diga que testou o que não testou.
10. **Contexto:** se a mudança altera o que está em `docs/contexto/`, atualize o arquivo no mesmo PR.

## Como validar localmente

```bash
docker compose up -d          # banco local de desenvolvimento e testes
cp .env.example .env          # PAYMENTS_MODE=fake e MAIL_MODE=file
npm ci
npm run lint
npm run typecheck
npm test
npm run test:integration      # não rode junto com o e2e: usam o mesmo banco de teste
npm run test:e2e              # quando mexer em telas ou fluxos
```

## Review guidelines

Ao revisar um PR (Codex via `@codex review`, ou Claude), verifique e comente:

- Segredos, credenciais ou dados pessoais no diff ou em logs: bloqueante.
- Dados de cartão recebidos ou armazenados: bloqueante.
- Confirmação de agendamento pelo retorno do navegador (deve ser só por webhook ou reconciliação): bloqueante.
- Webhook sem validação de assinatura ou sem idempotência; pagamento/reembolso sem chave de
  idempotência: bloqueante.
- Possibilidade de vender o mesmo horário duas vezes (a garantia é a chave única em `BookingBlock`
  na mesma transação): bloqueante.
- Preço calculado no cliente ou entrada sem validação no servidor: bloqueante.
- Migração existente em `prisma/migrations/` editada (deve ser criada uma nova): bloqueante.
- Teste removido ou pulado: bloqueante.
- Saída de testes ausente no PR enquanto não houver CI: pedir evidência.

Termine a revisão com um veredito: **aprovado**, **aprovado com ressalvas** ou **mudanças necessárias**,
e indique o SHA revisado.
