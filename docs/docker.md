# Docker (VPS)

Status: **testado só no ambiente de desenvolvimento** (build, subida, migrações, login no painel, tarefas). Ainda não rodou na VPS nem atrás do Traefik.

O desenvolvimento continua com `docker-compose.yml` (só o MySQL) e `npm run dev`. Os arquivos abaixo são para homologação e produção.

| Arquivo | Para quê |
|---|---|
| `Dockerfile` | Imagem `app` (site Next.js standalone, ~400 MB) e imagem `tools` (migrações, tarefas e scripts, ~2 GB) |
| `compose.vps.yml` | Banco MariaDB 11.4, migração, site e tarefa a cada minuto |
| `compose.traefik.yml` | Acrescenta as labels do Traefik e tira a porta do host |
| `.env.docker.example` | Modelo das variáveis. A cópia preenchida (`.env.docker`) fica fora do git e da imagem |

## Como fica

- `db`: só na rede `interna` (sem internet e sem porta publicada). Os dados ficam no volume `salao_dados`.
- `migrate`: roda `prisma migrate deploy` e termina. O site e as tarefas só sobem se ela terminar bem.
- `app`: porta `127.0.0.1:3000` (só na própria máquina). Com o Traefik, nenhuma porta.
- `jobs`: `src/jobs/run.ts` a cada 60 s.
- `app`, `jobs` e `migrate` rodam como usuário `node`, sem capabilities e com `no-new-privileges`.

`APP_URL` entra **no build** da imagem `app`, porque `next.config.ts` decide por ela se envia o HSTS. Trocou o domínio? Refaça o build (`--build`).

## Homologação (VM ou VPS, sem domínio)

```bash
git clone <repositório> salao && cd salao
cp .env.docker.example .env.docker
chmod 600 .env.docker
# preencher DB_PASSWORD e DB_ROOT_PASSWORD (ex.: openssl rand -hex 24)
docker compose -f compose.vps.yml --env-file .env.docker up -d --build
docker compose -f compose.vps.yml --env-file .env.docker ps   # app "healthy", migrate "Exited (0)"
```

Nesse modo (`APP_URL=http://localhost:3000`) o pagamento é simulado e os e-mails vão para `/app/.mail` dentro do container. Use só dados fictícios: os e-mails ficam em texto puro, com os links de gerenciamento. Mantenha a porta em `127.0.0.1`: sem proxy na frente, quem alcança a porta escolhe o próprio `X-Forwarded-For` e escapa do limite de tentativas. Para abrir no navegador da sua máquina:

```bash
ssh -L 3000:127.0.0.1:3000 usuario@servidor   # depois abrir http://localhost:3000
```

Conta do painel (a senha é digitada, não aparece):

```bash
docker compose -f compose.vps.yml --env-file .env.docker run --rm migrate \
  node_modules/.bin/tsx scripts/create-admin.ts dona@salao.com.br
```

O seed de exemplo se recusa a rodar fora de banco local. Cadastre serviços e profissionais pelo painel (`/admin/servicos`, `/admin/profissionais`).

E-mails gerados em homologação:

```bash
docker compose -f compose.vps.yml --env-file .env.docker exec app ls .mail
```

## Publicado (Traefik)

1. Concluir os bloqueios do [guia de publicação](deploy.md), item 1.
2. Em `.env.docker`: `PAYMENTS_MODE=mercadopago`, `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`, `MAIL_MODE=smtp`, `SMTP_URL`, `MAIL_FROM`, e as variáveis do Traefik (`DOMAIN`, `TRAEFIK_NETWORK`, `TRAEFIK_CERTRESOLVER`, `TRAEFIK_ENTRYPOINT`). Os nomes da rede, do entrypoint e do resolver são os do Traefik que já roda na VPS (`docker network ls`, configuração do Traefik).
   `compose.traefik.yml` monta `APP_URL=https://$DOMAIN` sozinho. Se `.env.docker` ainda estiver em `fake`/`file`, o site não sobe (de propósito).
3. Requisitos do Traefik da VPS: Docker Compose 2.24 ou mais novo (por causa do `!reset`), redirecionamento de `http` para `https` no entrypoint `web` e, se houver proxy na frente dele, `forwardedHeaders.trustedIPs` configurado. O site entra na rede do Traefik, que outros containers da VPS também usam: eles alcançam `app:3000` direto. Se der, use uma rede só entre o Traefik e o salão.
4. Subir:
   ```bash
   docker compose -f compose.vps.yml -f compose.traefik.yml --env-file .env.docker up -d --build
   ```
5. Fazer as conferências do item 5 do guia. A do `X-Forwarded-For` é obrigatória: `src/app/clientIp.ts` usa o último endereço da lista, que deve ser o que o Traefik acrescenta. Se houver outro proxy na frente do Traefik (Cloudflare, por exemplo), o último passa a ser o dele e todos os visitantes dividem o mesmo limite.

## Atualizar

```bash
git pull
docker compose -f compose.vps.yml [-f compose.traefik.yml] --env-file .env.docker up -d --build
```

A migração roda antes do site novo. Faça o backup antes (abaixo).

## Backup e restauração

```bash
set -a; . ./.env.docker; set +a
docker compose -f compose.vps.yml --env-file .env.docker exec -T db \
  mariadb-dump -usalao -p"$DB_PASSWORD" --single-transaction --routines salao | gzip > salao-$(date +%F).sql.gz
# restaurar (em banco vazio):
gunzip -c salao-AAAA-MM-DD.sql.gz | docker compose -f compose.vps.yml --env-file .env.docker exec -T db \
  mariadb -usalao -p"$DB_PASSWORD" salao
```

Guarde fora do servidor, com acesso restrito: o arquivo tem dados pessoais.

## Problemas comuns

| Sintoma | Causa |
|---|---|
| `app` unhealthy, log "Variáveis de ambiente ausentes ou inválidas: X" | Variável X faltando ou inválida em `.env.docker`. `fake` e `file` só valem com `APP_URL` local |
| `migrate` sai com erro | Banco ainda subindo ou `DB_PASSWORD` com caractere especial (use só letras, números, `-` e `_`) |
| Sem `strict-transport-security` em produção | Imagem feita com `APP_URL` http: refazer com `--build` |
| Todos os visitantes recebem "muitas tentativas" | Último `X-Forwarded-For` é o de um proxy, não o do visitante (veja acima) |
