import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it } from 'vitest';
import { reserve, SlotUnavailableError } from '@/services/reserve';
import { db, resetDb } from './setup';

// 2026-12-07 é segunda-feira.
const at = (time: string) => DateTime.fromISO(`2026-12-07T${time}`, { zone: 'America/Sao_Paulo' }).toJSDate();
const NOW = DateTime.fromISO('2026-12-01T10:00', { zone: 'America/Sao_Paulo' }).toJSDate();
const customer = { name: 'Cliente Teste', phone: '11999990000', email: 'cliente@example.com' };

let cut: number; // 60 min
let quick: number; // 15 min
let ana: number;
let bia: number;

beforeEach(async () => {
  await resetDb();
  const category = await db.category.create({ data: { name: 'Cabelo' } });
  const service = (name: string, durationMin: number) =>
    db.service.create({ data: { categoryId: category.id, name, description: '', durationMin, priceCents: 8000 } });
  cut = (await service('Corte', 60)).id;
  quick = (await service('Franja', 15)).id;
  const professional = (name: string) =>
    db.professional.create({
      data: {
        name,
        services: { create: [{ serviceId: cut }, { serviceId: quick }] },
        shifts: { create: [{ weekday: 1, startMin: 540, endMin: 1080 }] },
      },
    });
  ana = (await professional('Ana')).id;
  bia = (await professional('Bia')).id;
});

const book = (over: Partial<Parameters<typeof reserve>[1]> = {}) =>
  reserve(db, { serviceId: cut, professionalId: ana, startsAt: at('10:00'), customer, policyVersion: 'v1', now: NOW, ...over });

describe('reserve: happy path', () => {
  it('holds the slot for 30 minutes with the price and duration from the database', async () => {
    const booking = await book();
    const saved = await db.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { blocks: true } });

    expect(saved).toMatchObject({ status: 'RESERVED', priceCents: 8000, policyVersion: 'v1', policyAcceptedAt: NOW });
    expect(saved.holdExpiresAt.getTime() - NOW.getTime()).toBe(30 * 60_000);
    expect(saved.blocks).toHaveLength(4);
  });
  it('stores the exact UTC instants', async () => {
    const { id } = await book();
    const saved = await db.booking.findUniqueOrThrow({ where: { id } });
    expect(saved.startsAt.toISOString()).toBe('2026-12-07T13:00:00.000Z');
    expect(saved.endsAt.toISOString()).toBe('2026-12-07T14:00:00.000Z');
    const raw = await db.$queryRaw<{ s: string }[]>`SELECT CAST(startsAt AS CHAR) AS s FROM Booking WHERE id = ${id}`;
    expect(raw[0]?.s).toBe('2026-12-07 13:00:00');
  });
  it('allows back-to-back bookings', async () => {
    await book();
    await expect(book({ startsAt: at('11:00') })).resolves.toBeDefined();
  });
  it('allows the same time with another professional', async () => {
    await book();
    await expect(book({ professionalId: bia })).resolves.toBeDefined();
  });
});

describe('reserve: never sells the same time twice', () => {
  it('lets exactly one of 50 simultaneous attempts win', async () => {
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => book()));

    const losses = results.filter((r) => r.status === 'rejected');
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(losses.every((r) => r.reason instanceof SlotUnavailableError)).toBe(true);
    expect(await db.booking.count()).toBe(1);
    expect(await db.bookingBlock.count()).toBe(4);
  });
  it('never leaves overlapping bookings after 50 staggered attempts', async () => {
    const starts = ['10:00', '10:15', '10:30', '10:45', '11:00'];
    const results = await Promise.allSettled(Array.from({ length: 50 }, (_, i) => book({ startsAt: at(starts[i % 5]!) })));

    const won = results.filter((r) => r.status === 'fulfilled').length;
    expect(won).toBeGreaterThanOrEqual(1);
    expect(await db.booking.count()).toBe(won);
    expect(await db.bookingBlock.count()).toBe(won * 4);
    expect(results.every((r) => r.status === 'fulfilled' || r.reason instanceof SlotUnavailableError)).toBe(true);
  });
  it('gives two winners when 50 ask for any of two professionals', async () => {
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => book({ professionalId: null })));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    const bookings = await db.booking.findMany();
    expect(new Set(bookings.map((b) => b.professionalId))).toEqual(new Set([ana, bia]));
  });
  it('is enforced by the database even if the code is bypassed', async () => {
    const { id } = await book();
    const duplicate = db.bookingBlock.create({ data: { professionalId: ana, startsAt: at('10:00'), bookingId: id } });
    await expect(duplicate).rejects.toMatchObject({ code: 'P2002' });
  });
  it('writes nothing when only part of the time collides', async () => {
    await book({ serviceId: quick, startsAt: at('10:45') });
    await expect(book()).rejects.toBeInstanceOf(SlotUnavailableError);
    expect(await db.booking.count()).toBe(1);
    expect(await db.bookingBlock.count()).toBe(1);
  });
});

describe('reserve: concurrent time off', () => {
  it('waits for whoever holds the professional and then respects the new time off', async () => {
    let attempt: Promise<unknown> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Professional WHERE id = ${ana} FOR UPDATE`;
      await tx.timeOff.create({ data: { professionalId: ana, startsAt: at('09:00'), endsAt: at('18:00') } });
      attempt = book().catch((error: unknown) => error);
      const early = await Promise.race([attempt, new Promise((done) => setTimeout(done, 500, 'waiting'))]);
      expect(early).toBe('waiting');
    });
    expect(await attempt).toBeInstanceOf(SlotUnavailableError);
    expect(await db.booking.count()).toBe(0);
  });
});

describe('reserve: holds', () => {
  const minutesLater = (min: number) => new Date(NOW.getTime() + min * 60_000);

  it('still blocks one millisecond before the hold ends', async () => {
    await book();
    const now = new Date(minutesLater(30).getTime() - 1);
    await expect(book({ now })).rejects.toBeInstanceOf(SlotUnavailableError);
  });
  it('takes over an expired hold and marks it as expired', async () => {
    const old = await book();
    const fresh = await book({ now: minutesLater(30) });

    expect((await db.booking.findUniqueOrThrow({ where: { id: old.id } })).status).toBe('EXPIRED');
    const blocks = await db.bookingBlock.findMany();
    expect(blocks.map((b) => b.bookingId)).toEqual(Array(4).fill(fresh.id));
  });
  it('frees all blocks of an expired hold that overlaps only in part', async () => {
    await book();
    await book({ startsAt: at('10:45'), serviceId: quick, now: minutesLater(31) });
    expect(await db.bookingBlock.count()).toBe(1);
  });
  it('lets exactly one of 50 take over an expired hold', async () => {
    await book();
    const now = minutesLater(31);
    const results = await Promise.allSettled(Array.from({ length: 50 }, () => book({ now })));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.bookingBlock.count()).toBe(4);
  });
  it('never takes over a confirmed booking, however old the hold', async () => {
    const { id } = await book();
    await db.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });
    await expect(book({ now: minutesLater(600) })).rejects.toBeInstanceOf(SlotUnavailableError);
  });
});

describe('reserve: refuses what is not on offer', () => {
  const refused = async (over: Parameters<typeof book>[0]) => {
    await expect(book(over)).rejects.toBeInstanceOf(SlotUnavailableError);
    expect(await db.booking.count()).toBe(0);
  };

  it('refuses a time outside the shift', () => refused({ startsAt: at('08:00') }));
  it('refuses a service that would end after the shift', () => refused({ startsAt: at('17:15') }));
  it('refuses a time off the 15-minute grid', () => refused({ startsAt: at('10:07') }));
  it('refuses less than 2 hours of notice', () => refused({ now: at('08:01') }));
  it('refuses a time off of the professional', async () => {
    await db.timeOff.create({ data: { professionalId: ana, startsAt: at('10:30'), endsAt: at('12:00') } });
    await refused({});
  });
  it('refuses an inactive service', async () => {
    await db.service.update({ where: { id: cut }, data: { active: false } });
    await refused({});
  });
  it('refuses an inactive professional', async () => {
    await db.professional.update({ where: { id: ana }, data: { active: false } });
    await refused({});
  });
  it('refuses a professional who does not perform the service', async () => {
    await db.professionalService.deleteMany({ where: { professionalId: ana, serviceId: cut } });
    await refused({});
  });
});

describe('reserve: any professional', () => {
  it('breaks a tie by the lowest id', async () => {
    expect((await book({ professionalId: null })).professionalId).toBe(ana);
  });
  it('picks who has fewer bookings that day', async () => {
    await book({ startsAt: at('14:00') });
    expect((await book({ professionalId: null })).professionalId).toBe(bia);
  });
  it('does not count expired holds as bookings', async () => {
    await book({ startsAt: at('14:00') });
    const now = new Date(NOW.getTime() + 31 * 60_000);
    expect((await book({ professionalId: null, now })).professionalId).toBe(ana);
  });
});
