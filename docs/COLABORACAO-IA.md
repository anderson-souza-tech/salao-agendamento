# Colaboração Claude + Codex (ChatGPT)

Claude e Codex não conversam diretamente. O ponto de encontro é o GitHub: os dois leem e
escrevem nos mesmos arquivos, PRs, labels e runs do Actions. O Anderson é quem autoriza merge,
deploy e aceite.

## Papéis

| Papel | Quem | Faz | Não faz |
|---|---|---|---|
| Implementador | Claude **ou** Codex (um por item) | Branch, código, testes, PR com checklist | Aprovar o próprio PR, fazer merge ou deploy |
| Revisor cruzado | O outro agente | Revisa o diff, reexecuta a validação, dá veredito com SHA | Reescrever o PR do implementador sem combinar |
| CI | GitHub Actions (a criar) | Lint, tipos, testes unitários e de integração | — |
| Decisor | Anderson | Merge, deploy, aceite, mudanças de settings | — |

## Labels

| Label | Significado |
|---|---|
| `claude` | O Claude está com o item (implementando). |
| `codex` | O Codex está com o item (implementando). |
| `needs-cross-review` | O PR está pronto e aguarda revisão do outro agente. Sai quando a revisão termina. |

Regra: um item tem **uma** label de agente por vez. Para trocar de dono, o Anderson muda a label.

## Fluxo de uma mudança

1. **Issue ou pedido** do Anderson define objetivo e critérios de aceite.
2. **Implementação:** o agente coloca a sua label, cria a branch (`feat/...` ou `fix/...`)
   e abre o PR preenchendo o template.
3. **Verificação:** enquanto o repositório não tiver GitHub Actions, o implementador cola no PR a
   saída de lint, tipos e testes com o SHA testado, e o revisor reexecuta. Quando houver CI, vale o run verde.
4. **Revisão cruzada:** com `needs-cross-review`, o outro agente revisa.
   - Codex: comente `@codex review` no PR (requer a integração do Codex com o GitHub ativa).
   - Claude: peça a revisão do PR numa sessão do Claude informando o link do PR.
   O revisor registra o veredito (**aprovado / aprovado com ressalvas / mudanças necessárias**) e o
   SHA revisado. Se houver um novo commit depois da revisão, a revisão vale só até aquele SHA.
5. **Merge:** só o Anderson faz, depois de CI verde e revisão cruzada aprovada.
6. **Deploy (quando houver):** um agente escreve o plano (alvo, SHA/imagem, backup, passos,
   validação, rollback). O outro revisa o plano. O Anderson autoriza a janela e executa ou
   manda executar.
7. **Validação pós-deploy:** cada agente valida de forma independente e registra a evidência
   em `docs/validacoes/AAAA-MM-DD-salao-<assunto>.md` (copie o
   [TEMPLATE](validacoes/TEMPLATE.md)). Divergência entre as duas validações bloqueia o aceite.
8. **Aceite:** o Anderson marca o aceite funcional no registro de validação.

## Estados de uma mudança

`proposta → desenvolvimento → CI verde → revisão cruzada → merge → imagem publicada →
deploy conferido → validação dupla → aceite`

Nenhum estado implica o seguinte. Em especial: merge ≠ deploy ≠ aceite.

## Evitar trabalho em conflito

- Antes de começar, liste PRs abertos e labels. Se o arquivo ou a branch já está com o outro agente,
  não mexa: comente no item.
- Não faça push na branch do outro agente. Sugestões vão em comentário de revisão.
- Não use `force-push` em branch com PR aberto e revisão em andamento.

## Fonte de verdade

- Regras para agentes: [AGENTS.md](../AGENTS.md). O `CLAUDE.md` (PR #1) traz as convenções do Claude Code;
  depois do merge do #1, ele deve importar o `AGENTS.md` com a linha `@AGENTS.md`.
- Contexto do projeto: [docs/contexto/](contexto/). Atualize no mesmo PR quando a mudança alterar o que está lá.
- Evidências de validação: [docs/validacoes/](validacoes/).

## Origem do padrão

O mesmo padrão vale para os repositórios do DEVSYSTEM (Consultas, Finanças, Portfólio e Salão). Mudanças no padrão em si devem ser replicadas nos demais.
