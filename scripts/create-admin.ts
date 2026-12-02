/**
 * Cria a conta do painel ou troca a senha. A senha é digitada, não vai para o histórico do terminal:
 *   npx tsx --env-file=.env scripts/create-admin.ts dona@salao.com.br
 */
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createDb } from '../src/db';
import { createAdmin, WeakPasswordError } from '../src/services/auth';

const email = process.argv[2];
if (!email || !/^\S+@\S+\.\S+$/.test(email) || !process.env.DATABASE_URL) {
  console.error('Use: npx tsx --env-file=.env scripts/create-admin.ts <e-mail>');
  process.exit(1);
}

const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
const terminal = createInterface({ input: process.stdin, output: silent, terminal: true });
const lines = terminal[Symbol.asyncIterator]();
const readLine = async () => String((await lines.next()).value ?? '');
process.stdout.write('Senha (ao menos 12 caracteres, não aparece ao digitar): ');
const password = await readLine();
process.stdout.write('\nRepita a senha: ');
const repeated = await readLine();
terminal.close();
process.stdout.write('\n');

const db = createDb(process.env.DATABASE_URL);
try {
  if (password !== repeated) throw new WeakPasswordError();
  await createAdmin(db, email, password);
  console.log('Conta pronta. Sessões anteriores foram encerradas.');
} catch (error) {
  if (!(error instanceof WeakPasswordError)) throw error;
  console.error('Nada foi salvo: as senhas não são iguais ou têm menos de 12 caracteres.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
