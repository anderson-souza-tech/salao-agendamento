# Manutenção diária da homologação

Tudo na **VM** (`devsystem-homolog`). Comece sempre por:

```bash
cd ~/projetos/salao
S="docker compose -f compose.vps.yml --env-file .env.docker"
```

## 1. Está tudo de pé? (todo dia, 1 minuto)

```bash
$S ps -a
```

Esperado:

| Serviço | Situação |
|---|---|
| `app` | `Up ... (healthy)` |
| `db` | `Up ... (healthy)` |
| `jobs` | `Up ...` (o tempo aumenta; se ficar sempre em segundos, está reiniciando) |
| `migrate` | `Exited (0)`: ela roda e termina; **não** é erro |

Teste rápido do site, sem túnel:

```bash
curl -s -o /dev/null -w "site: HTTP %{http_code}\n" http://127.0.0.1:3000/
```

Esperado: `HTTP 200`.

## 2. Logs: procurar erros

```bash
$S logs --since 24h app  | grep -iE "error|erro|fail" | tail -20
$S logs --since 24h jobs | grep -iE "error|erro|fail" | tail -20
$S logs --tail 30 jobs        # as tarefas rodam a cada minuto (reserva vencida, lembretes, reconciliação)
```

Sem saída nos dois primeiros = nenhum erro nas últimas 24 h. Os logs não trazem dados pessoais.

Os alertas, a fila de e-mails e os reembolsos pendentes ficam no banco: veja a seção 6 de [consultas.sql](consultas.sql) ou o painel.

## 3. E-mails gerados (homologação grava em arquivo, não envia)

```bash
$S exec app ls -t .mail | head                                       # mais recentes primeiro
$S exec app sh -c 'cat ".mail/$(ls -t .mail | head -1)"'             # lê o último
```

## 4. Backup do banco (antes de qualquer atualização; e 1x por semana)

```bash
mkdir -p ~/backups && chmod 700 ~/backups
$S exec -T db sh -c 'mariadb-dump -u salao -p"$MARIADB_PASSWORD" --single-transaction --routines salao' \
  | gzip > ~/backups/salao-$(date +%F-%H%M).sql.gz
ls -lh ~/backups | tail -3                                           # o arquivo não pode ter 0 bytes
```

A senha fica dentro do container (não aparece na linha de comando da VM). O arquivo tem dados pessoais: guarde com acesso restrito.

Restaurar (apaga o conteúdo atual do banco: **só em homologação** e com certeza):

```bash
gunzip -c ~/backups/salao-AAAA-MM-DD-HHMM.sql.gz \
  | $S exec -T db sh -c 'mariadb -u salao -p"$MARIADB_PASSWORD" salao'
```

Limpar backups com mais de 30 dias:

```bash
find ~/backups -name 'salao-*.sql.gz' -mtime +30 -print -delete
```

## 5. Atualizar para a versão nova do GitHub

```bash
git status -sb | head -1         # branch atual
git pull                         # baixa a versão nova
git log --oneline -1             # confira o commit
# faça o backup (seção 4) antes de subir
$S up -d --build                 # reconstrói; a migração roda antes do site novo
$S ps -a                         # app healthy, migrate Exited (0), jobs Up
```

Se o HeidiSQL estiver em uso, acrescente `-f compose.heidisql.yml` no `up` para o banco continuar liberado (ver [tuneis.md](tuneis.md)).

## 6. Reiniciar quando algo travar

```bash
$S restart app            # só o site
$S restart jobs           # só as tarefas periódicas
$S up -d                  # sobe o que estiver parado, sem reconstruir
```

## 7. Conta do painel

```bash
# cria a conta ou troca a senha (mínimo 12 caracteres, digitada duas vezes e sem aparecer)
$S run --rm migrate node_modules/.bin/tsx scripts/create-admin.ts email@exemplo.com
```

Esqueceu a senha: rode o mesmo comando com o mesmo e-mail. A senha é trocada e as sessões abertas são encerradas.

## 8. Espaço em disco (1x por semana)

```bash
df -h /                   # uso do disco da VM
docker system df          # imagens, containers e volumes
docker image prune -f     # remove imagens antigas sem uso (não mexe no banco)
```

**Nunca** rode `docker compose down -v` nem `docker volume rm`: o `-v` apaga o volume `salao_dados`, ou seja, o banco inteiro.

## 9. Desligar e religar a homologação

```bash
$S stop                   # para tudo, dados preservados
$S start                  # volta
```

Com `restart: unless-stopped`, os containers voltam sozinhos quando a VM é reiniciada (a menos que tenham sido parados com `stop`).
