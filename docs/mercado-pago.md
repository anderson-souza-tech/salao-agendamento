# Prova do Mercado Pago (Tarefa 3)

Status: **em andamento** (05/12/2026). Credenciais de teste criadas; aplicação "Salao-Demonstracao", Checkout Pro com a **API de Preferences**.

> O painel avisa que a API de Preferences "será descontinuada em breve". **Antes da primeira publicação real, migrar para a API de Orders** (criação e consulta do pagamento; as regras do sistema não mudam).

## Como executar

1. Em "Suas integrações", no Mercado Pago, crie a aplicação e copie o Access Token de **teste**.
2. Grave em `.env`, na variável `MP_ACCESS_TOKEN`. Não envie por chat nem por e-mail.
3. `npx tsx --env-file=.env scripts/mp-spike.ts create`
4. Abra cada link, pague com comprador de teste e consulte com `status <referência>`.
5. `npx tsx --env-file=.env scripts/mp-spike.ts refund <id>` em um pagamento aprovado de teste.

## Perguntas

| Pergunta | Resposta |
|---|---|
| Pix aceita validade de 30 min no Checkout Pro? E 29? | A API aceita as duas validades (HTTP 201). Se o Pix respeita o prazo, só dá para ver onde o Pix aparece: no ambiente de teste ele **não aparece** (provável falta de chave Pix na conta de teste). Confirmar em produção, com autorização |
| O Pix continua disponível com `binary_mode: true`? | A API aceita `binary_mode` (HTTP 201). O Pix não aparece **nem sem** `binary_mode` no ambiente de teste, então o teste não responde: confirmar em produção |
| Cartão de teste pode ser aprovado e reembolsado? | pendente |
| Pix de teste pode ser aprovado e reembolsado? | pendente |
| Repetir o reembolso com a mesma chave cria só um? | pendente |

## Andamento

- [x] `create`: 3 preferências criadas (HTTP 201); a trava de conta de teste passou.
- [x] Pix ausente na tela de pagamento do link sem `binary_mode` (conta compradora de teste).
- [ ] Pagar com cartão de teste (Novo cartão, titular `APRO`, CPF `12345678909`), conferindo antes que a página está logada no **comprador de teste**.
- [ ] Ver se o Pix aparece nos links `pix30-binario` e `pix29-normal`.
- [ ] `status <referência>` e `refund <id>` (duas tentativas com a mesma chave devem gerar um só reembolso).

Comando na VM (container de ferramentas, lê o token do `.env.docker`):
`docker compose -f compose.vps.yml --env-file .env.docker run --rm --no-deps jobs node_modules/.bin/tsx scripts/mp-spike.ts <create|status|refund> [...]`
