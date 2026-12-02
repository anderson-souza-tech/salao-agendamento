# Prova do Mercado Pago (Tarefa 3)

Status: **pendente de credenciais de teste.** Nenhuma chamada à API foi feita.

## Como executar

1. Em "Suas integrações", no Mercado Pago, crie a aplicação e copie o Access Token de **teste**.
2. Grave em `.env`, na variável `MP_ACCESS_TOKEN`. Não envie por chat nem por e-mail.
3. `npx tsx --env-file=.env scripts/mp-spike.ts create`
4. Abra cada link, pague com comprador de teste e consulte com `status <referência>`.
5. `npx tsx --env-file=.env scripts/mp-spike.ts refund <id>` em um pagamento aprovado de teste.

## Perguntas

| Pergunta | Resposta |
|---|---|
| Pix aceita validade de 30 min no Checkout Pro? E 29? | pendente |
| O Pix continua disponível com `binary_mode: true`? | pendente |
| Cartão de teste pode ser aprovado e reembolsado? | pendente |
| Pix de teste pode ser aprovado e reembolsado? | pendente |
| Repetir o reembolso com a mesma chave cria só um? | pendente |
