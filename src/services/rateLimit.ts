import { createHash } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';

const HOUR_MS = 60 * 60_000;

/** Conta um uso nesta hora e diz se ainda está dentro do limite. A chave é guardada como hash. */
export async function allow(db: PrismaClient, subject: string, limit: number, now: Date): Promise<boolean> {
  const hour = Math.floor(now.getTime() / HOUR_MS);
  const key = createHash('sha256').update(`${subject}:${hour}`).digest('hex');
  const expiresAt = new Date((hour + 1) * HOUR_MS);
  // Soma em uma única instrução, antes de ler: usos simultâneos nunca passam do limite.
  await db.$executeRaw`INSERT INTO RateCounter (\`key\`, count, expiresAt) VALUES (${key}, 1, ${expiresAt}) ON DUPLICATE KEY UPDATE count = count + 1`;
  const { count } = await db.rateCounter.findUniqueOrThrow({ where: { key } });
  return count <= limit;
}
