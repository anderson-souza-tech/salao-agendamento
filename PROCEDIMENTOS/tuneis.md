# Túneis: abrir o site e o banco no notebook

A homologação só escuta em `127.0.0.1` da VM. Do notebook, o acesso é por túnel SSH.

- VM de homologação: `192.168.0.188`, usuário `devsystem` (mesma rede do notebook)
- Site: porta `3000` · Banco (quando liberado): porta `3307`

## 1. Só o site

No **notebook** (PowerShell ou terminal):

```bash
ssh -L 3000:127.0.0.1:3000 devsystem@192.168.0.188
```

Deixe o terminal aberto e acesse:

- Site: http://localhost:3000
- Painel: http://localhost:3000/admin

Se a porta 3000 do notebook estiver ocupada, troque o primeiro número: `-L 3100:127.0.0.1:3000` e use http://localhost:3100.

## 2. Site e banco (HeidiSQL)

### 2.1 Liberar o banco na VM (uma vez; continua liberado até você fechar)

Na **VM**:

```bash
cd ~/projetos/salao
cp PROCEDIMENTOS/compose.heidisql.yml .          # só na primeira vez
S="docker compose -f compose.vps.yml --env-file .env.docker"
$S -f compose.heidisql.yml up -d db
$S -f compose.heidisql.yml ps db                  # deve mostrar 127.0.0.1:3307->3306/tcp
```

### 2.2 Túnel com as duas portas

No **notebook**:

```bash
ssh -L 3000:127.0.0.1:3000 -L 3307:127.0.0.1:3307 devsystem@192.168.0.188
```

### 2.3 Conexão no HeidiSQL (sessão `SALAO-HOMOLOG`)

| Campo | Valor |
|---|---|
| Tipo de rede | MariaDB or MySQL (TCP/IP) |
| Host / porta | `127.0.0.1` / `3307` |
| Usuário | `salao` (nunca o root) |
| Senha | valor de `DB_PASSWORD` no `.env.docker` da VM (48 caracteres) |
| Banco | `salao` |

Para ver a senha na VM (não envie a ninguém):

```bash
grep '^DB_PASSWORD=' ~/projetos/salao/.env.docker | cut -d= -f2
```

### 2.4 Fechar o acesso ao banco

Na **VM** (os dados continuam no volume):

```bash
cd ~/projetos/salao
docker compose -f compose.vps.yml --env-file .env.docker up -d db
```

## Problemas comuns

| Mensagem | Causa provável | O que fazer |
|---|---|---|
| `Lost connection ... handshake` | Banco não liberado (2.1) ou túnel sem `-L 3307` | Refaça 2.1 e abra o túnel do 2.2 |
| `Access denied for user 'salao'` | Senha colada errada | Copie de novo os 48 caracteres, sem espaços |
| `channel N: open failed: connect failed` (no terminal do ssh) | Nada escutando na porta da VM | Confira `ss -ltn \| grep -E '3000\|3307'` na VM |
| Site não abre em localhost:3000 | Túnel fechado ou app parado | Reabra o túnel; na VM, `$S ps` (ver manutenção) |
| `Permission denied (publickey)` no git da VM | Chave de leitura do GitHub | `ssh -T github-salao` deve cumprimentar o repositório |
