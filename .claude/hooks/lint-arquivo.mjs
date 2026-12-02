// PostToolUse: roda o ESLint (zero avisos) no arquivo recém-editado.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8'));
const filePath = input.tool_input?.file_path;
if (!filePath || !/\.(ts|tsx|js|mjs|cjs)$/.test(filePath)) process.exit(0);

const root = process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd();
const abs = path.resolve(root, filePath);
const rel = path.relative(root, abs);
const eslint = path.join(root, 'node_modules', '.bin', 'eslint');
// Fora do projeto, arquivo apagado ou dependências não instaladas: nada a fazer.
if (rel.startsWith('..') || !existsSync(abs) || !existsSync(eslint)) process.exit(0);

const result = spawnSync(eslint, ['--max-warnings=0', '--no-warn-ignored', rel], { cwd: root, encoding: 'utf8' });
if (result.status === 0) process.exit(0);

process.stderr.write(`ESLint encontrou problemas em ${rel} (o projeto exige zero avisos):\n${result.stdout}${result.stderr}`);
process.exit(2);
