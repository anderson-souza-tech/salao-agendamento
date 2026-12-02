import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it } from 'vitest';
import { getCatalog, getWeek } from '@/services/availability';
import { reserve } from '@/services/reserve';
import { db, resetDb } from './setup';

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'America/Sao_Paulo' }).toJSDate();
const local = (d: Date) => DateTime.fromJSDate(d, { zone: 'America/Sao_Paulo' }).toFormat('HH:mm');
const NOW = at('2026-12-01T10:00');
const MON = '2026-12-07';
const customer = { name: 'Cliente', phone: '11999990000', email: 'c@example.com' };
let cut: number, ana: number, bia: number;

beforeEach(async () => {
  await resetDb();
  const category = await db.category.create({ data: { name: 'Cabelo' } });
  cut = (await db.service.create({ data: { categoryId: category.id, name: 'Corte', description: '', durationMin: 60, priceCents: 8000 } })).id;
  const professional = (name: string, endMin: number) =>
    db.professional.create({
      data: { name, services: { create: { serviceId: cut } }, shifts: { create: { weekday: 1, startMin: 540, endMin } } },
    });
  ana = (await professional('Ana', 600)).id;
  bia = (await professional('Bia', 630)).id;
});

const week = (over: Partial<Parameters<typeof getWeek>[1]> = {}) =>
  getWeek(db, { serviceId: cut, professionalId: null, from: MON, now: NOW, ...over });
const monday = async (over: Parameters<typeof week>[0] = {}) => (await week(over))[0]?.slots.map(local);

describe('getWeek', () => {
  it('returns seven days from the given date', async () => {
    expect((await week()).map((d) => d.date)).toEqual(
      ['07', '08', '09', '10', '11', '12', '13'].map((d) => `2026-12-${d}`),
    );
  });
  it('merges everyone without repeating times for any professional', async () => {
    expect(await monday()).toEqual(['09:00', '09:15', '09:30']);
  });
  it('shows only the chosen professional', async () => {
    expect(await monday({ professionalId: ana })).toEqual(['09:00']);
  });
  it('keeps a time while at least one professional is free', async () => {
    await reserve(db, { serviceId: cut, professionalId: ana, startsAt: at(`${MON}T09:00`), customer, policyVersion: 'v', now: NOW });
    expect(await monday()).toContain('09:00');
    expect(await monday({ professionalId: ana })).toEqual([]);
  });
  it('offers the time again when the hold expires', async () => {
    await reserve(db, { serviceId: cut, professionalId: ana, startsAt: at(`${MON}T09:00`), customer, policyVersion: 'v', now: NOW });
    const now = new Date(NOW.getTime() + 30 * 60_000);
    expect(await monday({ professionalId: ana, now })).toEqual(['09:00']);
  });
  it('respects a time off that spans several days', async () => {
    await db.timeOff.create({ data: { professionalId: bia, startsAt: at('2026-12-05T00:00'), endsAt: at('2026-12-09T00:00') } });
    expect(await monday({ professionalId: bia })).toEqual([]);
  });
  it('offers nothing for an unknown service or professional', async () => {
    expect(await monday({ serviceId: 999999 })).toEqual([]);
    expect(await monday({ professionalId: 999999 })).toEqual([]);
  });
});

describe('getCatalog', () => {
  const names = async () => (await getCatalog(db)).flatMap((c) => c.services.map((s) => s.name));

  it('lists services by category', async () => {
    expect((await getCatalog(db))[0]).toMatchObject({ name: 'Cabelo', services: [{ name: 'Corte', priceCents: 8000 }] });
  });
  it('hides an inactive service and its empty category', async () => {
    await db.service.update({ where: { id: cut }, data: { active: false } });
    expect(await getCatalog(db)).toEqual([]);
  });
  it('hides a service with no active professional', async () => {
    await db.professional.updateMany({ data: { active: false } });
    expect(await names()).toEqual([]);
  });
});
