import type { PrismaClient } from '@/generated/prisma/client';
import { lockProfessionals, releaseExpiredHolds } from '@/services/reserve';
import { inTransaction } from '@/services/transaction';

export async function expireHolds(db: PrismaClient, now: Date): Promise<void> {
  const expired = await db.booking.findMany({
    where: { status: 'RESERVED', holdExpiresAt: { lte: now } },
    select: { professionalId: true, startsAt: true, endsAt: true },
  });
  for (const { professionalId, startsAt, endsAt } of expired) {
    await inTransaction(db, async (tx) => {
      await lockProfessionals(tx, [professionalId]);
      await releaseExpiredHolds(tx, professionalId, startsAt, endsAt, now);
    });
  }
}
