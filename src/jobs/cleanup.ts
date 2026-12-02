import type { PrismaClient } from '@/generated/prisma/client';

const DAY_MS = 24 * 60 * 60_000;

/** Só dados técnicos. O prazo de guarda dos dados de clientes depende de decisão do salão (LGPD). */
export async function cleanUp(db: PrismaClient, now: Date): Promise<void> {
  await db.adminSession.deleteMany({ where: { expiresAt: { lte: now } } });
  await db.loginAttempt.deleteMany({ where: { at: { lte: new Date(now.getTime() - DAY_MS) } } });
  await db.rateCounter.deleteMany({ where: { expiresAt: { lte: now } } });
}
