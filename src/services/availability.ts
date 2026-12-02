import { DateTime } from 'luxon';
import { availableSlots, ZONE, type Interval, type Shift } from '@/domain/availability';
import type { Prisma, PrismaClient } from '@/generated/prisma/client';

type Client = PrismaClient | Prisma.TransactionClient;

export type Busy = { professionalId: number; isBooking: boolean } & Interval;

export function findCandidates(client: Client, serviceId: number, professionalId: number | null) {
  return client.professional.findMany({
    where: { active: true, services: { some: { serviceId } }, ...(professionalId === null ? {} : { id: professionalId }) },
    select: { id: true, name: true, shifts: true },
    orderBy: { id: 'asc' },
  });
}

/** Folgas e agendamentos que ocupam a agenda. Reserva vencida não ocupa. */
export async function loadBusy(
  client: Client,
  ids: number[],
  from: Date,
  to: Date,
  now: Date,
  exceptBookingId?: string,
): Promise<Busy[]> {
  const overlaps = { professionalId: { in: ids }, startsAt: { lt: to }, endsAt: { gt: from } };
  const select = { professionalId: true, startsAt: true, endsAt: true };
  const timeOffs = await client.timeOff.findMany({ where: overlaps, select });
  const bookings = await client.booking.findMany({
    select,
    where: {
      ...overlaps,
      id: { not: exceptBookingId },
      OR: [
        { status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] } },
        { status: 'RESERVED', holdExpiresAt: { gt: now } },
      ],
    },
  });
  const toBusy = (isBooking: boolean) => (row: { professionalId: number; startsAt: Date; endsAt: Date }) => ({
    professionalId: row.professionalId,
    isBooking,
    start: row.startsAt,
    end: row.endsAt,
  });
  return [...timeOffs.map(toBusy(false)), ...bookings.map(toBusy(true))];
}

export function getCatalog(db: PrismaClient) {
  const bookable = { active: true, professionals: { some: { professional: { active: true } } } };
  return db.category.findMany({
    where: { services: { some: bookable } },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    include: { services: { where: bookable, orderBy: { id: 'asc' } } },
  });
}

export function getBookableService(db: PrismaClient, id: number) {
  return db.service.findFirst({
    where: { id, active: true, professionals: { some: { professional: { active: true } } } },
  });
}

export type WeekInput = { serviceId: number; professionalId: number | null; from: string; now: Date };

type WeekSlotsInput = {
  candidates: { id: number; shifts: Shift[] }[];
  durationMin: number;
  from: string;
  now: Date;
  exceptBookingId?: string;
};

/** Sete dias a partir de `from` (AAAA-MM-DD), com os horários livres de cada um. */
export async function weekSlots(db: PrismaClient, { candidates, durationMin, from, now, exceptBookingId }: WeekSlotsInput) {
  const first = DateTime.fromISO(from, { zone: ZONE }).startOf('day');
  const days = Array.from({ length: 7 }, (_, i) => first.plus({ days: i }));
  const ids = candidates.map((c) => c.id);
  const busy = await loadBusy(db, ids, first.toJSDate(), first.plus({ days: 7 }).toJSDate(), now, exceptBookingId);

  return days.map((day) => {
    const date = day.toISODate()!;
    const times = new Set<number>();
    for (const { id, shifts } of candidates) {
      const own = busy.filter((b) => b.professionalId === id);
      for (const slot of availableSlots({ date, durationMin, shifts, busy: own, now })) times.add(slot.getTime());
    }
    return { date, slots: [...times].sort((a, b) => a - b).map((t) => new Date(t)) };
  });
}

export async function getWeek(db: PrismaClient, { serviceId, professionalId, from, now }: WeekInput) {
  const service = await getBookableService(db, serviceId);
  const candidates = service ? await findCandidates(db, serviceId, professionalId) : [];
  return weekSlots(db, { candidates, durationMin: service?.durationMin ?? 0, from, now });
}
