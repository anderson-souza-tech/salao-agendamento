import { readdirSync, readFileSync } from 'node:fs';
import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAdmin, findSession, login, logout, WeakPasswordError } from '@/services/auth';
import { getDay, listAlerts, markOutcome, OutcomeError, resolveAlert } from '@/services/adminBooking';
import { getWeek } from '@/services/availability';
import { createTimeOff, removeTimeOff } from '@/services/block';
import { saveCategory, saveService } from '@/services/catalog';
import { reserve, SlotUnavailableError } from '@/services/reserve';
import { saveProfessional } from '@/services/staff';
import { db, resetDb } from './setup';

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'America/Sao_Paulo' }).toJSDate();
const NOW = at('2026-12-01T10:00');
const START = at('2026-12-07T10:00');
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const customer = { name: 'Maria Silva', phone: '11999990000', email: 'maria@example.com' };
let category: number, cut: number, ana: number;

beforeEach(async () => {
  await resetDb();
  category = (await db.category.create({ data: { name: 'Cabelo' } })).id;
  cut = (await db.service.create({ data: { categoryId: category, name: 'Corte', description: '', durationMin: 60, priceCents: 8000 } })).id;
  ana = (
    await db.professional.create({
      data: { name: 'Ana', services: { create: { serviceId: cut } }, shifts: { create: { weekday: 1, startMin: 540, endMin: 1080 } } },
    })
  ).id;
});

const book = (startsAt = START, now = NOW) =>
  reserve(db, { serviceId: cut, professionalId: ana, startsAt, customer, policyVersion: 'v', now });
const confirm = async (startsAt = START) => {
  const { id } = await book(startsAt);
  await db.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });
  return id;
};
const monday = async (now = NOW) =>
  (await getWeek(db, { serviceId: cut, professionalId: ana, from: '2026-12-07', now }))[0]!.slots.length;

describe('login', () => {
  const EMAIL = 'dona@example.com';
  const PASSWORD = 'senha-de-teste-comprida';
  beforeEach(() => createAdmin(db, EMAIL, PASSWORD));
  const enter = (over: Partial<Parameters<typeof login>[1]> = {}) =>
    login(db, { email: EMAIL, password: PASSWORD, ip: '10.0.0.1', now: NOW, ...over });

  it('stores the password with Argon2id', async () => {
    expect((await db.adminUser.findFirstOrThrow()).passwordHash).toMatch(/^\$argon2id\$/);
  });
  it('refuses to create an admin with a short password', async () => {
    await expect(createAdmin(db, 'x@example.com', 'curta123456')).rejects.toBeInstanceOf(WeakPasswordError);
  });
  it('enters, ignoring case and spaces in the e-mail', async () => {
    expect(await enter({ email: ' Dona@Example.com ' })).toMatchObject({ ok: true });
  });
  it.each([{ password: 'errada' }, { password: '' }, { email: 'outra@example.com' }, { email: '' }])('refuses %j with the same answer', async (over) => {
    expect(await enter(over)).toEqual({ ok: false, reason: 'invalid' });
  });
  it('stores only the hash of the session', async () => {
    const result = await enter();
    if (!result.ok) throw new Error('login falhou');
    expect((await db.adminSession.findFirstOrThrow()).hash).not.toBe(result.token);
    expect(await findSession(db, result.token, NOW)).toMatchObject({ email: EMAIL });
    expect(await findSession(db, (await db.adminSession.findFirstOrThrow()).hash, NOW)).toBeNull();
  });
  it('ends the session after 12 hours', async () => {
    const result = await enter();
    if (!result.ok) throw new Error('login falhou');
    expect(await findSession(db, result.token, later(12 * 60 - 1))).not.toBeNull();
    expect(await findSession(db, result.token, later(12 * 60))).toBeNull();
  });
  it('logout ends only that session', async () => {
    const first = await enter();
    const second = await enter();
    if (!first.ok || !second.ok) throw new Error('login falhou');
    await logout(db, first.token);
    expect(await findSession(db, first.token, NOW)).toBeNull();
    expect(await findSession(db, second.token, NOW)).not.toBeNull();
  });
  it('changing the password ends open sessions and refuses the old one', async () => {
    const result = await enter();
    if (!result.ok) throw new Error('login falhou');
    await createAdmin(db, EMAIL, 'outra-senha-de-teste');
    expect(await findSession(db, result.token, NOW)).toBeNull();
    expect(await enter()).toMatchObject({ ok: false });
    expect(await enter({ password: 'outra-senha-de-teste' })).toMatchObject({ ok: true });
  });
  it.each([undefined, '', 'x', "' OR 1=1"])('has no session for %j', async (token) => {
    await enter();
    expect(await findSession(db, token, NOW)).toBeNull();
  });
  it('blocks the e-mail on an address after 5 failures, even with the right password, and frees it in 15 minutes', async () => {
    for (let i = 0; i < 5; i++) await enter({ password: 'errada' });
    expect(await enter()).toEqual({ ok: false, reason: 'blocked' });
    expect(await enter({ now: later(15) })).toMatchObject({ ok: true });
  });
  it('an attacker on one address does not lock the owner out of another', async () => {
    for (let i = 0; i < 5; i++) await enter({ password: 'errada', ip: '203.0.113.9' });
    expect(await enter({ ip: '203.0.113.9' })).toEqual({ ok: false, reason: 'blocked' });
    expect(await enter({ ip: '10.0.0.2' })).toMatchObject({ ok: true });
  });
  it('entering from another address does not free the attacker', async () => {
    for (let i = 0; i < 5; i++) await enter({ password: 'errada', ip: '203.0.113.9' });
    expect(await enter({ ip: '10.0.0.2' })).toMatchObject({ ok: true });
    expect(await enter({ password: 'errada', ip: '203.0.113.9' })).toEqual({ ok: false, reason: 'blocked' });
  });
  it('blocks the e-mail everywhere after 50 failures from many addresses, and frees it in 15 minutes', async () => {
    for (let i = 0; i < 50; i++) await enter({ password: 'errada', ip: `10.0.1.${Math.floor(i / 5)}` });
    expect(await enter({ ip: '10.0.2.1' })).toEqual({ ok: false, reason: 'blocked' });
    expect(await enter({ ip: '10.0.2.1', now: later(15) })).toMatchObject({ ok: true });
  });
  it('blocks an address that tries many e-mails', async () => {
    for (let i = 0; i < 20; i++) await enter({ email: `u${i}@example.com` });
    expect(await enter()).toEqual({ ok: false, reason: 'blocked' });
    expect(await enter({ ip: '10.0.0.2' })).toMatchObject({ ok: true });
  });
  it('does not let simultaneous attempts pass the limit', async () => {
    const results = await Promise.all(Array.from({ length: 15 }, () => enter({ password: 'errada' })));
    expect(results.filter((r) => !r.ok && r.reason === 'invalid').length).toBeLessThanOrEqual(5);
  });
  it('entering correctly clears the failures of that e-mail', async () => {
    for (let i = 0; i < 4; i++) await enter({ password: 'errada' });
    await enter();
    for (let i = 0; i < 4; i++) await enter({ password: 'errada' });
    expect(await enter()).toMatchObject({ ok: true });
  });
});

describe('panel files', () => {
  const root = 'src/app/admin/(painel)';
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).map((f) => `${root}/${f.replaceAll('\\', '/')}`);

  it('every page checks the login', () => {
    const pages = files.filter((f) => f.endsWith('page.tsx'));
    expect(pages.length).toBeGreaterThanOrEqual(6);
    expect(pages.filter((f) => !readFileSync(f, 'utf8').includes('await requireAdmin()'))).toEqual([]);
  });
  it('every action checks the login on its first line', () => {
    const actions = files.filter((f) => f.endsWith('actions.ts'));
    expect(actions.length).toBeGreaterThanOrEqual(4);
    for (const file of actions) {
      const bodies = readFileSync(file, 'utf8').split(/export async function \w+/).slice(1);
      expect(bodies.length, file).toBeGreaterThan(0);
      for (const body of bodies) expect(body, file).toMatch(/^\([^)]*\)[^{]*\{\n {2}await requireAdmin\(\);/);
    }
  });
});

describe('categories and services', () => {
  const data = { name: 'Escova', description: '', durationMin: 30, priceCents: 5000, active: true };

  it('creates and edits a service', async () => {
    expect(await saveService(db, null, { ...data, categoryId: category })).toEqual({ ok: true });
    const { id } = await db.service.findFirstOrThrow({ where: { name: 'Escova' } });
    await saveService(db, id, { ...data, categoryId: category, name: 'Escova longa' });
    expect(await db.service.findUnique({ where: { id } })).toMatchObject({ name: 'Escova longa' });
  });
  it('a new price or duration does not touch existing bookings', async () => {
    const { id } = await book();
    await saveService(db, cut, { ...data, categoryId: category, priceCents: 9900, durationMin: 120 });
    const booking = await db.booking.findUniqueOrThrow({ where: { id } });
    expect(booking.priceCents).toBe(8000);
    expect(booking.endsAt).toEqual(at('2026-12-07T11:00'));
  });
  it('a deactivated service stops being offered', async () => {
    await saveService(db, cut, { ...data, categoryId: category, active: false });
    expect(await monday()).toBe(0);
  });
  it('refuses an unknown category or service', async () => {
    expect(await saveService(db, null, { ...data, categoryId: 999999 })).toMatchObject({ ok: false });
    expect(await saveService(db, 999999, { ...data, categoryId: category })).toMatchObject({ ok: false });
  });
  it('refuses a repeated or empty category name', async () => {
    expect(await saveCategory(db, null, 'Unhas')).toEqual({ ok: true });
    expect(await saveCategory(db, null, 'Unhas')).toMatchObject({ ok: false });
    expect(await saveCategory(db, null, '  ')).toMatchObject({ ok: false });
    expect(await saveCategory(db, 999999, 'Pele')).toMatchObject({ ok: false });
  });
});

describe('professionals', () => {
  const data = { name: 'Bia', active: true, serviceIds: [] as number[], shifts: [{ weekday: 1, startMin: 540, endMin: 600 }] };

  it('creates with services and hours, and starts being offered', async () => {
    expect(await saveProfessional(db, null, { ...data, serviceIds: [cut] })).toEqual({ ok: true });
    const { id } = await db.professional.findFirstOrThrow({ where: { name: 'Bia' } });
    const [day] = await getWeek(db, { serviceId: cut, professionalId: id, from: '2026-12-07', now: NOW });
    expect(day!.slots).toHaveLength(1);
  });
  it('new hours change the times on offer and keep existing bookings', async () => {
    const id = await confirm();
    await saveProfessional(db, ana, { ...data, name: 'Ana', serviceIds: [cut] });
    expect(await monday()).toBe(1);
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe('CONFIRMED');
    expect(await db.bookingBlock.count({ where: { bookingId: id } })).toBe(4);
  });
  it('deactivating stops new bookings and keeps the existing ones', async () => {
    const id = await confirm();
    await saveProfessional(db, ana, { ...data, name: 'Ana', active: false, serviceIds: [cut] });
    expect(await monday()).toBe(0);
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe('CONFIRMED');
  });
  it('refuses unknown services, changing nothing', async () => {
    expect(await saveProfessional(db, ana, { ...data, serviceIds: [cut, 999999] })).toMatchObject({ ok: false });
    expect(await db.professional.findUnique({ where: { id: ana } })).toMatchObject({ name: 'Ana' });
    expect(await db.shift.findMany({ where: { professionalId: ana } })).toMatchObject([{ endMin: 1080 }]);
  });
  it('refuses an unknown professional', async () => {
    expect(await saveProfessional(db, 999999, data)).toMatchObject({ ok: false });
  });
  it('two simultaneous edits never mix their hours', async () => {
    const edit = (startMin: number) =>
      saveProfessional(db, ana, { ...data, serviceIds: [cut], shifts: [{ weekday: 1, startMin, endMin: startMin + 60 }] });
    for (let round = 0; round < 5; round++) {
      // Sem linhas para apagar, só a trava do profissional separa uma edição da outra.
      await db.shift.deleteMany({ where: { professionalId: ana } });
      await db.professionalService.deleteMany({ where: { professionalId: ana } });
      const results = await Promise.all([edit(540), edit(600), edit(660), edit(720)]);
      expect(results.every((r) => r.ok)).toBe(true);
      expect(await db.shift.count({ where: { professionalId: ana } })).toBe(1);
    }
  });
});

describe('time off', () => {
  const off = (from = '2026-12-07T09:00', to = '2026-12-07T18:00', now = NOW) =>
    createTimeOff(db, { professionalId: ana, startsAt: at(from), endsAt: at(to), reason: null }, now);

  it('removes the times and gives them back when deleted', async () => {
    const before = await monday();
    expect(await off()).toEqual({ ok: true });
    expect(await monday()).toBe(0);
    await removeTimeOff(db, (await db.timeOff.findFirstOrThrow()).id);
    expect(await monday()).toBe(before);
  });
  it('refuses over a confirmed booking and lists the conflict', async () => {
    const id = await confirm();
    expect(await off()).toMatchObject({ ok: false, conflicts: [{ id, customerName: 'Maria Silva' }] });
    expect(await db.timeOff.count()).toBe(0);
  });
  it('refuses over a live hold, accepts over an expired one', async () => {
    await book();
    expect(await off()).toMatchObject({ ok: false });
    expect(await off(undefined, undefined, later(30))).toEqual({ ok: true });
  });
  it('accepts when it only touches a booking', async () => {
    await confirm();
    expect(await off('2026-12-07T11:00', '2026-12-07T12:00')).toEqual({ ok: true });
    expect(await off('2026-12-07T09:00', '2026-12-07T10:00')).toEqual({ ok: true });
  });
  it('accepts over a canceled booking', async () => {
    const id = await confirm();
    await db.booking.update({ where: { id }, data: { status: 'CANCELED' } });
    expect(await off()).toEqual({ ok: true });
  });
  it('refuses an unknown professional', async () => {
    const result = await createTimeOff(db, { professionalId: 999999, startsAt: at('2026-12-07T09:00'), endsAt: START, reason: null }, NOW);
    expect(result).toMatchObject({ ok: false });
  });
  it('never coexists with a simultaneous reservation', async () => {
    for (let i = 0; i < 10; i++) {
      await db.bookingBlock.deleteMany();
      await db.booking.deleteMany();
      await db.timeOff.deleteMany();
      const [blocked, reserved] = await Promise.all([
        off(),
        book().then(() => true, (e: unknown) => (e instanceof SlotUnavailableError ? false : Promise.reject(e))),
      ]);
      expect(Number(blocked.ok) + Number(reserved)).toBe(1);
    }
  });
  it('waits for whoever holds the professional before deciding', async () => {
    let blocking: ReturnType<typeof off> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Professional WHERE id = ${ana} FOR UPDATE`;
      await tx.booking.create({
        data: {
          serviceId: cut, professionalId: ana, status: 'CONFIRMED', startsAt: START, endsAt: at('2026-12-07T11:00'), holdExpiresAt: NOW,
          priceCents: 8000, customerName: 'X', customerPhone: '1', customerEmail: 'x', policyVersion: 'v', policyAcceptedAt: NOW,
        },
      });
      blocking = off();
      expect(await Promise.race([blocking, new Promise((done) => setTimeout(done, 500, 'waiting'))])).toBe('waiting');
    });
    expect(await blocking).toMatchObject({ ok: false });
  });
});

describe('agenda', () => {
  it('groups the day by professional, in order, with customer and payment', async () => {
    await confirm(at('2026-12-07T14:00'));
    const id = await confirm();
    await db.payment.create({ data: { bookingId: id, amountCents: 8000, status: 'APPROVED' } });
    const [group] = await getDay(db, '2026-12-07', NOW);
    expect(group!.name).toBe('Ana');
    expect(group!.bookings.map((b) => DateTime.fromJSDate(b.startsAt).setZone('America/Sao_Paulo').hour)).toEqual([10, 14]);
    expect(group!.bookings[0]).toMatchObject({ customerName: 'Maria Silva', payment: { status: 'APPROVED' } });
  });
  it('leaves out other days, expired reservations and those waiting beyond the hold', async () => {
    await confirm(at('2026-12-14T10:00'));
    await book();
    expect((await getDay(db, '2026-12-07', NOW))[0]!.bookings).toHaveLength(1);
    expect((await getDay(db, '2026-12-07', later(30)))[0]!.bookings).toHaveLength(0);
  });
  it('shows canceled bookings and inactive professionals that have bookings', async () => {
    const id = await confirm();
    await db.booking.update({ where: { id }, data: { status: 'CANCELED' } });
    await db.professional.update({ where: { id: ana }, data: { active: false } });
    expect((await getDay(db, '2026-12-07', NOW))[0]!.bookings).toHaveLength(1);
    expect(await getDay(db, '2026-12-14', NOW)).toEqual([]);
  });
});

describe('outcome', () => {
  const mark = (id: string, outcome: 'COMPLETED' | 'NO_SHOW', now = START) => markOutcome(db, { bookingId: id, outcome, now });

  it.each(['COMPLETED', 'NO_SHOW'] as const)('marks as %s, without refund', async (outcome) => {
    const id = await confirm();
    await mark(id, outcome);
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe(outcome);
    expect(await db.outbox.count({ where: { kind: 'refund' } })).toBe(0);
  });
  it('refuses before the start', async () => {
    const id = await confirm();
    await expect(mark(id, 'NO_SHOW', new Date(START.getTime() - 1))).rejects.toBeInstanceOf(OutcomeError);
  });
  it.each(['RESERVED', 'EXPIRED', 'CANCELED', 'COMPLETED', 'NO_SHOW'] as const)('refuses when %s', async (status) => {
    const id = await confirm();
    await db.booking.update({ where: { id }, data: { status } });
    await expect(mark(id, 'COMPLETED')).rejects.toBeInstanceOf(OutcomeError);
  });
  it('only one of several simultaneous outcomes wins', async () => {
    const id = await confirm();
    const results = await Promise.allSettled([mark(id, 'COMPLETED'), mark(id, 'NO_SHOW'), mark(id, 'COMPLETED')]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
  it('refuses an unknown booking', async () => {
    await expect(mark('00000000-0000-4000-8000-000000000000', 'COMPLETED')).rejects.toBeInstanceOf(OutcomeError);
  });
});

describe('alerts', () => {
  beforeEach(async () => {
    await db.alert.create({ data: { dedupeKey: 'a', kind: 'payment.mismatch', details: { providerId: '1' } } });
    await db.alert.create({ data: { dedupeKey: 'b', kind: 'refund.failed', details: { providerId: '2' }, resolvedAt: NOW } });
  });
  it('lists only what is open', async () => {
    expect(await listAlerts(db)).toMatchObject([{ kind: 'payment.mismatch' }]);
  });
  it('can be marked as resolved', async () => {
    const [alert] = await listAlerts(db);
    await resolveAlert(db, alert!.id, NOW);
    expect(await listAlerts(db)).toEqual([]);
  });
});
