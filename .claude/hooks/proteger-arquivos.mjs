// PreToolUse: bloqueia edição de arquivos sensíveis ou gerados.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
const filePath = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
if (!filePath) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const rel = path.relative(root, path.resolve(root, filePath)).split(path.sep).join('/');
const name = path.basename(rel);

function block(reason) {
  process.stderr.write(`Bloqueado pelo hook do projeto: ${rel}. ${reason}\n`);
  process.exit(2);
}

if (rel.startsWith('..')) process.exit(0);

if (name.startsWith('.env') && !name.endsWith('.example')) {
  block('Arquivos .env guardam credenciais. Peça para a pessoa editar, ou altere o arquivo .example correspondente.');
}
if (rel === 'package-lock.json') {
  block('Use npm install/uninstall para mudar dependências (e pergunte antes de adicionar uma).');
}
if (rel.startsWith('src/generated/')) {
  block('Código gerado pelo Prisma. Altere prisma/schema.prisma e rode npx prisma generate.');
}
if (rel.startsWith('prisma/migrations/') && existsSync(path.join(root, rel))) {
  block('Migração já existente não deve ser alterada. Crie uma nova com npx prisma migrate dev.');
}
process.exit(0);
