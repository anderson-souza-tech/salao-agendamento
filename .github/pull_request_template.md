## Objetivo

<!-- O que muda e por quê. Link da issue ou do pedido. -->

## Responsáveis

- Implementador: <!-- Claude | Codex | Anderson -->
- Revisor cruzado: <!-- o outro agente -->
- Labels: <!-- claude | codex + needs-cross-review -->

## Mudanças

<!-- Arquivos afetados, efeitos colaterais, migrações. -->

## Validação

| Item | Valor |
|---|---|
| Ambiente | <!-- local / CI / homologação isolada --> |
| SHA testado | <!-- commit --> |
| Comandos | <!-- os comandos exatos --> |
| Resultado | <!-- saída resumida, sem segredos --> |
| Run do CI | <!-- link do run verde no último commit --> |

- [ ] CI verde no último commit do PR
- [ ] Testes novos ou ajustados para a mudança (ou justificativa de por que não há)
- [ ] Somente dados fictícios; nenhuma cobrança real nem e-mail real (`PAYMENTS_MODE=fake`, `MAIL_MODE=file`)
- [ ] Nenhum segredo, `.env` ou dump no diff
- [ ] `docs/contexto/` atualizado, se a mudança altera o contexto

**Confirmado:** <!-- o que foi testado de fato -->
**Não verificado:** <!-- o que ficou de fora -->

## Migração e rollback

- Migração de banco: <!-- não | sim: qual e se é reversível -->
- Rollback: <!-- como voltar (imagem/commit anterior) sem perder dados -->

## Revisão cruzada

- [ ] Revisão do outro agente registrada, com veredito e SHA revisado

## Merge ≠ deploy ≠ aceite

- [ ] Entendido: o merge não publica nada. Deploy exige plano revisado e autorização do Anderson.
- Deploy previsto: <!-- não | sim: alvo e plano em docs/validacoes/ -->
