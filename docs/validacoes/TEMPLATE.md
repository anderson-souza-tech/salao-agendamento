# Validação: <assunto>

> Copie para `docs/validacoes/AAAA-MM-DD-salao-<assunto>.md`. Sem segredos e sem dados reais.

| Campo | Valor |
|---|---|
| Data / hora | <!-- AAAA-MM-DD HH:MM (America/Sao_Paulo) --> |
| PR(s) | <!-- #n --> |
| SHA / imagem | <!-- commit e tag/digest --> |
| Ambiente | <!-- homologação isolada / produção --> |
| Compose e perfis | <!-- arquivos e perfis ativos --> |
| Integrações | <!-- PAYMENTS_MODE=fake/sandbox, MAIL_MODE=file; nenhuma cobrança ou e-mail real --> |
| Autorização | <!-- Anderson, data, escopo --> |

## Plano (preparado por um agente, revisado pelo outro)

- Backup: <!-- dump, data e restauração testada onde --> 
- Passos: <!-- -->
- Critérios de sucesso: <!-- -->
- Rollback: <!-- voltar à imagem anterior; o que fazer com migrações -->
- Revisão do plano: <!-- agente, veredito, data -->

## Validação 1: Claude

| Verificação | Comando | Resultado | OK? |
|---|---|---|---|
| Saúde da aplicação | | | |
| Reserva e disponibilidade | | | |
| Reserva concorrente no mesmo horário | | | |
| Pagamento (PAYMENTS_MODE=fake ou sandbox) | | | |
| Tarefas periódicas (sem envio real) | | | |

## Validação 2: Codex

| Verificação | Comando | Resultado | OK? |
|---|---|---|---|
| Saúde da aplicação | | | |
| Reserva e disponibilidade | | | |
| Reserva concorrente no mesmo horário | | | |
| Pagamento (PAYMENTS_MODE=fake ou sandbox) | | | |
| Tarefas periódicas (sem envio real) | | | |

## Divergências

<!-- Diferenças entre as duas validações. Qualquer divergência aberta bloqueia o aceite. -->

## Resultado

- Estado: <!-- validado | validado com ressalvas | reprovado | rollback executado -->
- Pendências: <!-- -->
- Aceite funcional (Anderson): <!-- sim/não, data -->
