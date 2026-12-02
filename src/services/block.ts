import type { TimeOffData } from '@/domain/adminForms';
import type { PrismaClient } from '@/generated/prisma/client';
import { lockProfessionals } from './reserve';
import { inTransaction } from './transaction';

export type Conflict = { id: string; customerName: string; startsAt: Date };
export type BlockResult = { ok: true } | { ok: false; conflicts: Conflict[] };

/** Nunca cobre um agendamento ou uma reserva em andamento: devolve a lista para o salão resolver antes. */
export function createTimeOff(db: PrismaClient, data: TimeOffData, now: Date): Promise<BlockResult> {
  const { professionalId, startsAt, endsAt } = data;
  return inTransaction<BlockResult>(db, async (tx) => {
    await lockProfessionals(tx, [professionalId]);
    if (!(await tx.professional.findUnique({ where: { id: professionalId } }))) return { ok: false, conflicts: [] };

    const conflicts = await tx.booking.findMany({
      where: {
        professionalId,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        OR: [{ status: 'CONFIRMED' }, { status: 'RESERVED', holdExpiresAt: { gt: now } }],
      },
      select: { id: true, customerName: true, startsAt: true },
      orderBy: { startsAt: 'asc' },
    });
    if (conflicts.length > 0) return { ok: false, conflicts };
    await tx.timeOff.create({ data });
    return { ok: true };
  });
}

export async function removeTimeOff(db: PrismaClient, id: number): Promise<void> {
  await db.timeOff.deleteMany({ where: { id } });
}
