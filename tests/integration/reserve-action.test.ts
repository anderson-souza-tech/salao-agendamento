import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it } from 'vitest';
import { POLICY } from '@/content/policy';
import { submitReservation } from '@/services/submitReservation';
import { db, resetDb } from './setup';

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'America/Sao_Paulo' }).toJSDate();
const NOW = at('2026-12-01T10:00');
let cut: number, ana: number;

beforeEach(async () => {
  await resetDb();
  const category = await db.category.create({ data: { name: 'Cabelo' } });
  cut = (await db.service.create({ data: { categoryId: category.id, name: 'Corte', description: '', durationMin: 60, priceCents: 8000 } })).id;
  ana = (
    await db.professional.create({
      data: { name: 'Ana', services: { create: { serviceId: cut } }, shifts: { create: { weekday: 1, startMin: 540, endMin: 1080 } } },
    })
  ).id;
});

const submit = (over: Record<string, string> = {}, remove: string[] = []) => {
  const form = new FormData();
  const fields = {
    serviceId: String(cut), professional: String(ana), startsAt: at('2026-12-07T10:00').toISOString(),
    name: 'Maria Silva', phone: '11999990000', email: 'maria@example.com', policy: 'on', ...over,
  };
  for (const [key, value] of Object.entries(fields)) if (!remove.includes(key)) form.set(key, value);
  return submitReservation(db, form, NOW, '10.0.0.1');
};

describe('submitReservation', () => {
  it('reserves and records the acceptance with date and policy version', async () => {
    expect(await submit()).toMatchObject({ ok: true });
    expect(await db.booking.findFirstOrThrow()).toMatchObject({
      customerName: 'Maria Silva', policyVersion: POLICY.version, policyAcceptedAt: NOW,
    });
  });
  it('ignores price, duration and policy version sent by the browser', async () => {
    await submit({ priceCents: '1', durationMin: '15', policyVersion: 'forjada', status: 'CONFIRMED' });
    const booking = await db.booking.findFirstOrThrow();
    expect(booking).toMatchObject({ priceCents: 8000, status: 'RESERVED', policyVersion: POLICY.version });
    expect(booking.endsAt.getTime() - booking.startsAt.getTime()).toBe(60 * 60_000);
  });
  it('accepts any professional', async () => {
    expect(await submit({ professional: 'qualquer' })).toMatchObject({ ok: true });
  });
  it('returns field errors and reserves nothing', async () => {
    const result = await submit({ phone: '123' }, ['policy']);
    expect(result).toMatchObject({ ok: false, errors: { phone: expect.any(String), policy: expect.any(String) } });
    expect(await db.booking.count()).toBe(0);
  });
  it('says the time is gone when someone else took it', async () => {
    await submit();
    expect(await submit({ email: 'outra@example.com' })).toMatchObject({ ok: false, errors: { slot: expect.any(String) } });
  });
  it.each([
    ['serviceId', 'abc'], ['serviceId', '-1'], ['serviceId', '1.5'], ['serviceId', '99999999999999'],
    ['professional', ''], ['professional', '1 OR 1=1'], ['startsAt', 'amanhã'], ['startsAt', ''], ['startsAt', '2026-12-07'],
  ])('refuses a forged %s = "%s" without crashing', async (field, value) => {
    expect(await submit({ [field]: value })).toMatchObject({ ok: false, errors: { slot: expect.any(String) } });
    expect(await db.booking.count()).toBe(0);
  });
});
