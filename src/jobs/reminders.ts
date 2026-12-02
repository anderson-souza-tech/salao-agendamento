import type { PrismaClient } from '@/generated/prisma/client';
import { queueEmail } from '@/services/enqueue';

const DAY_MS = 24 * 60 * 60_000;

/** Lembrete para quem escolheu o horário com ao menos 24h de antecedência. */
export async function queueReminders(db: PrismaClient, now: Date): Promise<void> {
  const upcoming = await db.booking.findMany({
    where: { status: 'CONFIRMED', startsAt: { gt: now, lte: new Date(now.getTime() + DAY_MS) } },
    select: { id: true, startsAt: true, slotChosenAt: true },
  });
  for (const { id, startsAt, slotChosenAt } of upcoming) {
    if (startsAt.getTime() - slotChosenAt.getTime() < DAY_MS) continue;
    // O horário faz parte da chave: se for remarcado, há um novo lembrete e o antigo é descartado.
    await queueEmail(db, 'email.reminder', id, startsAt.toISOString());
  }
}
