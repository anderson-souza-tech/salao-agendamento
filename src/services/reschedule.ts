import { DateTime } from 'luxon';
import { availableSlots, blocksFor, ZONE } from '@/domain/availability';
import { customerRights } from '@/domain/booking';
import type { PrismaClient } from '@/generated/prisma/client';
import { findCandidates, loadBusy, weekSlots } from './availability';
import { queueEmail } from './enqueue';
import { lockProfessionals, releaseExpiredHolds, SlotUnavailableError } from './reserve';
import { inTransaction, isPrismaError } from './transaction';

export class RescheduleError extends Error {
  /** `late_changed`: a tela avisou (ou não) da remarcação com menos de 24h e isso mudou; o cliente precisa confirmar de novo. */
  constructor(readonly reason: 'not_allowed' | 'late_changed' = 'not_allowed') {
    super('Este agendamento não pode ser remarcado');
    this.name = 'RescheduleError';
  }
}

const durationOf = (b: { startsAt: Date; endsAt: Date }) => (b.endsAt.getTime() - b.startsAt.getTime()) / 60_000;

/**
 * Mesmo serviço, profissional, duração e preço. O horário antigo só é liberado se o novo for garantido.
 * `expectLate`: se a tela avisou que é a remarcação única com menos de 24h (sem reembolso depois dela).
 */
export async function reschedule(
  db: PrismaClient,
  input: { bookingId: string; startsAt: Date; now: Date; expectLate: boolean },
): Promise<void> {
  const { bookingId, startsAt, now, expectLate } = input;
  try {
    await inTransaction(db, async (tx) => {
      const target = await tx.booking.findUnique({ where: { id: bookingId }, select: { professionalId: true } });
      if (!target) throw new RescheduleError();
      const { professionalId } = target;
      await lockProfessionals(tx, [professionalId]);

      const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
      const rights = customerRights(booking, now);
      if (booking.status !== 'CONFIRMED' || !rights.reschedule) throw new RescheduleError('not_allowed');
      if (rights.lateReschedule !== expectLate) throw new RescheduleError('late_changed');

      const durationMin = durationOf(booking);
      const day = DateTime.fromJSDate(startsAt, { zone: ZONE }).startOf('day');
      const [professional] = await findCandidates(tx, booking.serviceId, professionalId);
      const busy = await loadBusy(tx, [professionalId], day.toJSDate(), day.plus({ days: 1 }).toJSDate(), now, bookingId);
      const slots = availableSlots({ date: day.toISODate()!, durationMin, shifts: professional?.shifts ?? [], busy, now });
      const isFree = slots.some((slot) => slot.getTime() === startsAt.getTime());
      if (!isFree || startsAt.getTime() === booking.startsAt.getTime()) throw new SlotUnavailableError();

      const endsAt = new Date(startsAt.getTime() + durationMin * 60_000);
      await releaseExpiredHolds(tx, professionalId, startsAt, endsAt, now);
      await tx.bookingBlock.deleteMany({ where: { bookingId } });
      await tx.bookingBlock.createMany({
        data: blocksFor(startsAt, durationMin).map((block) => ({ professionalId, startsAt: block, bookingId })),
      });
      const lateRescheduledAt = rights.lateReschedule ? now : null;
      await tx.booking.update({ where: { id: bookingId }, data: { startsAt, endsAt, slotChosenAt: now, lateRescheduledAt } });
      await queueEmail(tx, 'email.rescheduled', bookingId, now.toISOString());
    });
  } catch (error) {
    if (isPrismaError(error, 'P2002')) throw new SlotUnavailableError();
    throw error;
  }
}

/** Horários para remarcar. O próprio agendamento não ocupa a agenda, e o horário atual não é oferecido. */
export async function getRescheduleWeek(db: PrismaClient, bookingId: string, from: string, now: Date) {
  const booking = await db.booking.findUniqueOrThrow({ where: { id: bookingId } });
  const candidates = await findCandidates(db, booking.serviceId, booking.professionalId);
  const week = await weekSlots(db, { candidates, durationMin: durationOf(booking), from, now, exceptBookingId: bookingId });
  return week.map(({ date, slots }) => ({ date, slots: slots.filter((s) => s.getTime() !== booking.startsAt.getTime()) }));
}
