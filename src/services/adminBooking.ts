import { DateTime } from 'luxon';
import { ZONE } from '@/domain/availability';
import { canTransition } from '@/domain/booking';
import type { PrismaClient } from '@/generated/prisma/client';
import { lockProfessionals } from './reserve';
import { inTransaction } from './transaction';

/** Agenda de um dia, por profissional. Inativos só aparecem se tiverem algo no dia. */
export async function getDay(db: PrismaClient, date: string, now: Date) {
  const day = DateTime.fromISO(date, { zone: ZONE }).startOf('day');
  const period = { gte: day.toJSDate(), lt: day.plus({ days: 1 }).toJSDate() };
  const professionals = await db.professional.findMany({
    orderBy: { id: 'asc' },
    include: {
      bookings: {
        where: {
          startsAt: period,
          OR: [
            { status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELED'] } },
            { status: 'RESERVED', holdExpiresAt: { gt: now } },
          ],
        },
        include: { service: true, payment: true },
        orderBy: { startsAt: 'asc' },
      },
    },
  });
  return professionals.filter((p) => p.active || p.bookings.length > 0);
}

export class OutcomeError extends Error {
  constructor() {
    super('Este agendamento não pode receber esta marcação');
    this.name = 'OutcomeError';
  }
}

type Outcome = { bookingId: string; outcome: 'COMPLETED' | 'NO_SHOW'; now: Date };

export function markOutcome(db: PrismaClient, { bookingId, outcome, now }: Outcome): Promise<void> {
  return inTransaction(db, async (tx) => {
    const target = await tx.booking.findUnique({ where: { id: bookingId }, select: { professionalId: true } });
    if (!target) throw new OutcomeError();
    await lockProfessionals(tx, [target.professionalId]);
    const { status, startsAt } = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
    if (!canTransition(status, outcome) || startsAt > now) throw new OutcomeError();
    await tx.booking.update({ where: { id: bookingId }, data: { status: outcome } });
  });
}

export function listAlerts(db: PrismaClient) {
  return db.alert.findMany({ where: { resolvedAt: null }, orderBy: { id: 'asc' } });
}

export async function resolveAlert(db: PrismaClient, id: number, now: Date): Promise<void> {
  await db.alert.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: now } });
}
