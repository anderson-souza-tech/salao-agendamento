# Guia de publicação

Status: **não executado.** Nenhuma etapa foi testada em servidor real.

Com Docker (VPS): [docker.md](docker.md). Os itens 1, 3 e 5 valem igual; os comandos dos itens 4, 6 e 7 mudam.

## 1. Bloqueios: não publicar sem

- [ ] Orientação jurídica sobre o art. 49 do CDC e a regra de 24h
- [ ] Prazo de guarda dos dados e contato de privacidade em `src/content/salon.ts`; texto de `/privacidade` revisado
- [ ] Nome, endereço, serviços, preços e equipe reais
- [ ] Tarefa 3 respondida em `docs/mercado-pago.md` (prazo do Pix, `binary_mode`, reembolso)
- [ ] Envio de e-mail real testado, com SPF e DKIM do domínio configurados
- [ ] Alerta do `npm audit` (effect, via Prisma) reavaliado

## 2. Servidor

- Node.js 24 e MySQL 8 (ou MariaDB compatível: rodar antes toda a suíte contra ele)
- HTTPS obrigatório
- Tarefa agendada **a cada minuto**. Se o plano não permitir, as reservas continuam expirando na consulta, mas lembretes, reembolsos e reconciliação atrasam.

## 3. Variáveis de ambiente

Cadastrar no painel da hospedagem, nunca em arquivo sincronizado ou versionado.

| Variável | Produção |
|---|---|
| `DATABASE_URL` | usuário próprio, só com acesso a este banco |
| `APP_URL` | `https://` e o domínio final, sem barra no fim. Precisa existir **também no build** (item 4): `next.config.ts` lê no build para ativar o HSTS |
| `PAYMENTS_MODE` | `mercadopago` (o site não inicia com `fake` em domínio real) |
| `MP_ACCESS_TOKEN` | credencial de produção |
| `MP_WEBHOOK_SECRET` | gerado em Suas integrações > Webhooks |
| `MAIL_MODE` | `smtp` |
| `SMTP_URL`, `MAIL_FROM` | do provedor de e-mail |

## 4. Publicar

1. Backup do banco (item 6), se já houver dados.
2. `npm ci`
3. `npx prisma migrate deploy`
4. `npm run build`, com `APP_URL` já definida (sem ela o site sobe sem HSTS e sem aviso)
5. `npm start`
6. Criar a conta do painel: `npx tsx --env-file=<arquivo fora do projeto> scripts/create-admin.ts <e-mail>`
7. Agendar a cada minuto: `npm run jobs`
8. Webhook no Mercado Pago, evento "Pagamentos": `https://<domínio>/api/webhooks/mercadopago`

`npx prisma db seed` é só para desenvolvimento e se recusa a rodar fora de banco local.

## 5. Conferir depois de publicar

- [ ] Cabeçalhos: `content-security-policy` e `strict-transport-security` presentes. Sem `strict-transport-security`, refazer o build com `APP_URL` definida
- [ ] `/simulador/qualquer` responde 404
- [ ] Último endereço de `X-Forwarded-For` é mesmo o do visitante. Se for o de um proxy, todos dividem o mesmo limite e o site recusa reservas: ajustar `src/app/clientIp.ts`. Conferir também que o visitante não consegue forjá-lo: enviar `X-Forwarded-For: 1.2.3.4` e ver que o endereço registrado continua sendo o real. Os limites de login e de reserva por endereço dependem disso
- [ ] Um Pix e um cartão de valor baixo: pagar, confirmar, receber e-mail, cancelar e conferir o reembolso (**com autorização do salão**)
- [ ] Desligar o webhook, pagar e conferir que a reconciliação confirma
- [ ] Reembolso sem saldo aparece como alerta no painel

## 6. Backup

- Diário, fora do servidor, com acesso restrito (contém dados pessoais):
  `mysqldump --single-transaction --routines <banco>`
- Testar a restauração em outro banco antes de abrir ao público e a cada mês.

## 7. Voltar atrás

1. Voltar o código para a versão anterior, `npm ci`, `npm run build`, `npm start`.
2. As migrações até aqui só acrescentam, exceto `manage_tokens`, que remove uma coluna nunca usada. Código anterior a ela não roda no banco novo.
3. Restaurar o backup é o último recurso: perde agendamentos e pagamentos feitos depois dele. Antes, exportar `Booking` e `Payment` e conciliar com o Mercado Pago.

## 8. Operação

- Alertas aparecem no topo da agenda. Reembolso com falha costuma ser falta de saldo.
- `npm run jobs` termina com código 1 se uma etapa falhar: configurar aviso na hospedagem.
- Os registros guardam só o tipo do erro, sem dados pessoais.
