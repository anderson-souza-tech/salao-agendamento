# Procedimentos da homologação

Roteiros do dia a dia para o ambiente de homologação do salão (VM `devsystem-homolog`, pasta `~/projetos/salao`).

| Arquivo | Para quê |
|---|---|
| [tuneis.md](tuneis.md) | Abrir o site e o banco no notebook (túnel SSH e HeidiSQL) |
| [consultas.sql](consultas.sql) | Consultas prontas para o HeidiSQL: conferência, agenda, pagamentos, fila, alertas e o cadastro da Podologia |
| [manutencao-diaria.md](manutencao-diaria.md) | Comandos de verificação, logs, backup, atualização e limpeza |
| [compose.heidisql.yml](compose.heidisql.yml) | Arquivo extra que publica o banco só para a VM (uso do HeidiSQL) |

Regras que valem para todos:

- **Só homologação.** Na publicação o banco não tem porta publicada e o acesso é outro (ver `docs/docker.md`).
- **Nunca** copie senhas do `.env.docker` para estes arquivos, para o chat ou para o Git.
- Use dados fictícios. Cadastros do dia a dia vão pelo painel (`/admin`), que valida preço, duração e horários; o banco direto é para consultar.
