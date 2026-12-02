import { DateTime } from 'luxon';
import { availableSlots, blocksFor, pickProfessional, ZONE } from '@/domain/availability';
import { Prisma, type PrismaClient } from '@/generated/prisma/client';
import { inTransaction, isPrismaError } from './transaction';
import { findCandidates, loadBusy } from './availability';

const HOLD_MS = 30 * 60_000;

export class SlotUnavailableError extends Error {
  constructor() {
    super('Este horário não está mais disponível');
    this.name = 'SlotUnavailableError';
  }
}

export type ReserveInput = {
  serviceId: number;
  /** null = qualquer profissional */
  professionalId: number | null;
  startsAt: Date;
  customer: { name: string; phone: string; email: string };
  policyVersion: string;
  now: Date;
};

type Tx = Prisma.TransactionClient;

export async function reserve(db: PrismaClient, input: ReserveInput) {
  try {
    return await inTransaction(db, (tx) => reserveInTx(tx, input));
  } catch (error) {
    if (isPrismaError(error, 'P2002')) throw new SlotUnavailableError();
    throw error;
  }
}

async function reserveInTx(tx: Tx, { serviceId, professionalId, startsAt, customer, policyVersion, now }: ReserveInput) {
  const service = await tx.service.findFirst({ where: { id: serviceId, active: true } });
  if (!service) throw new SlotUnavailableError();

  const candidates = await findCandidates(tx, serviceId, professionalId);
  if (candidates.length === 0) throw new SlotUnavailableError();

  // Uma reserva por vez para cada profissional, sempre travando na mesma ordem.
  const ids = candidates.map((c) => c.id);
  await lockProfessionals(tx, ids);

  const day = DateTime.fromJSDate(startsAt, { zone: ZONE }).startOf('day');
  const endsAt = new Date(startsAt.getTime() + service.durationMin * 60_000);

  const busy = await loadBusy(tx, ids, day.toJSDate(), day.plus({ days: 1 }).toJSDate(), now);
  const free: { id: number; bookings: number }[] = [];
  for (const { id, shifts } of candidates) {
    const own = busy.filter((b) => b.professionalId === id);
    const slots = availableSlots({ date: day.toISODate()!, durationMin: service.durationMin, shifts, busy: own, now });
    if (slots.some((slot) => slot.getTime() === startsAt.getTime())) {
      free.push({ id, bookings: own.filter((b) => b.isBooking).length });
    }
  }

  const chosen = pickProfessional(free);
  if (chosen === null) throw new SlotUnavailableError();

  await releaseExpiredHolds(tx, chosen, startsAt, endsAt, now);

  const booking = await tx.booking.create({
    data: {
      serviceId,
      professionalId: chosen,
      startsAt,
      endsAt,
      holdExpiresAt: new Date(now.getTime() + HOLD_MS),
      priceCents: service.priceCents,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerEmail: customer.email,
      policyVersion,
      policyAcceptedAt: now,
      slotChosenAt: now,
    },
  });
  await tx.bookingBlock.createMany({
    data: blocksFor(startsAt, service.durationMin).map((block) => ({
      professionalId: chosen,
      startsAt: block,
      bookingId: booking.id,
    })),
  });
  return booking;
}

/** Toda mudança de agenda trava o profissional antes, sempre na mesma ordem. */
export async function lockProfessionals(tx: Tx, ids: number[]) {
  await tx.$queryRaw`SELECT id FROM Professional WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
}

export async function releaseExpiredHolds(tx: Tx, professionalId: number, start: Date, end: Date, now: Date, exceptId?: string) {
  const expired = await tx.booking.findMany({
    where: { professionalId, status: 'RESERVED', holdExpiresAt: { lte: now }, startsAt: { lt: end }, endsAt: { gt: start }, id: { not: exceptId } },
    select: { id: true },
  });
  for (const { id } of expired) {
    // Só expira se ainda estiver reservado: um pagamento pode ter confirmado no meio tempo.
    const { count } = await tx.booking.updateMany({ where: { id, status: 'RESERVED' }, data: { status: 'EXPIRED' } });
    if (count === 1) await tx.bookingBlock.deleteMany({ where: { bookingId: id } });
  }
}
