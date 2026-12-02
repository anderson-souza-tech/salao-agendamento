import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import type { PrismaClient } from '@/generated/prisma/client';
import { inTransaction } from './transaction';

const MINUTE_MS = 60_000;
export const SESSION_MS = 12 * 60 * MINUTE_MS;
const WINDOW_MS = 15 * MINUTE_MS;
// Por e-mail no mesmo endereço: um atacante em um só endereço não trava o acesso de quem está em outro.
const MAX_PER_EMAIL_AND_IP = 5;
const MAX_PER_IP = 20;
// Teto por e-mail somando todos os endereços, contra ataque vindo de muitos endereços.
const MAX_PER_EMAIL = 50;
const MIN_PASSWORD = 12;

export class WeakPasswordError extends Error {
  constructor() {
    super(`A senha precisa ter ao menos ${MIN_PASSWORD} caracteres`);
    this.name = 'WeakPasswordError';
  }
}

const normalize = (email: string) => email.trim().toLowerCase().slice(0, 190);
const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/** Cria a conta ou troca a senha. Trocar a senha encerra as sessões abertas. O padrão da biblioteca é Argon2id. */
export async function createAdmin(db: PrismaClient, email: string, password: string): Promise<void> {
  if (password.length < MIN_PASSWORD) throw new WeakPasswordError();
  const passwordHash = await hash(password);
  const { id } = await db.adminUser.upsert({
    where: { email: normalize(email) },
    create: { email: normalize(email), passwordHash },
    update: { passwordHash },
  });
  await db.adminSession.deleteMany({ where: { userId: id } });
}

type LoginInput = { email: string; password: string; ip: string; now: Date };
export type LoginResult = { ok: true; token: string } | { ok: false; reason: 'invalid' | 'blocked' };

let dummyHash: Promise<string> | undefined;

export async function login(db: PrismaClient, { email: rawEmail, password, ip, now }: LoginInput): Promise<LoginResult> {
  const email = normalize(rawEmail);
  // A tentativa é contada antes de conferir a senha, para que tentativas simultâneas não furem o limite.
  if (!(await countAttempt(db, email, ip, now))) return { ok: false, reason: 'blocked' };

  const user = await db.adminUser.findUnique({ where: { email } });
  // Sem conta, confere contra um hash qualquer: o tempo de resposta não revela quais e-mails existem.
  const stored = user?.passwordHash ?? (await (dummyHash ??= hash(randomBytes(16).toString('hex'))));
  const matches = await verify(stored, password.slice(0, 1000));
  if (!user || !matches) return { ok: false, reason: 'invalid' };

  const token = randomBytes(32).toString('base64url');
  await db.adminSession.create({ data: { hash: hashOf(token), userId: user.id, expiresAt: new Date(now.getTime() + SESSION_MS) } });
  // Só as falhas deste endereço: entrar não deve liberar quem tenta de outro.
  await db.loginAttempt.deleteMany({ where: { email, ip } });
  return { ok: true, token };
}

function countAttempt(db: PrismaClient, email: string, ip: string, now: Date): Promise<boolean> {
  const since = new Date(now.getTime() - WINDOW_MS);
  return inTransaction(db, async (tx) => {
    // Uma contagem por vez. Só a contagem: a conferência da senha, que é lenta, fica fora da trava.
    await tx.$queryRaw`SELECT id FROM AdminUser ORDER BY id LIMIT 1 FOR UPDATE`;
    const byEmailAndIp = await tx.loginAttempt.count({ where: { email, ip, at: { gt: since } } });
    const byIp = await tx.loginAttempt.count({ where: { ip, at: { gt: since } } });
    const byEmail = await tx.loginAttempt.count({ where: { email, at: { gt: since } } });
    if (byEmailAndIp >= MAX_PER_EMAIL_AND_IP || byIp >= MAX_PER_IP || byEmail >= MAX_PER_EMAIL) return false;
    await tx.loginAttempt.create({ data: { email, ip, at: now } });
    return true;
  });
}

export async function findSession(db: PrismaClient, token: string | undefined, now: Date) {
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const session = await db.adminSession.findUnique({ where: { hash: hashOf(token) }, include: { user: true } });
  return session && session.expiresAt > now ? { email: session.user.email } : null;
}

export async function logout(db: PrismaClient, token: string): Promise<void> {
  await db.adminSession.deleteMany({ where: { hash: hashOf(token) } });
}
