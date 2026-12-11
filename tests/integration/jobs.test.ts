import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Mail } from '@/integrations/email';
import { FakeGateway } from '@/integrations/payments/fake';
import type { ProviderPayment } from '@/integrations/payments/types';
import { cleanUp } from '@/jobs/cleanup';
import { runOutbox } from '@/jobs/outbox';
import { reconcile } from '@/jobs/reconcile';
import { queueReminders } from '@/jobs/reminders';
import { cancelBooking } from '@/services/cancel';
import { processEvents } from '@/services/processEvents';
import { allow } from '@/services/rateLimit';
import { reschedule } from '@/services/reschedule';
import { reserve } from '@/services/reserve';
import { settlePayment } from '@/services/settlePayment';
import { startPayment } from '@/services/startPayment';
import { submitReservation } from '@/services/submitReservation';
import { db, resetDb } from './setup';

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'America/Sao_Paulo' }).toJSDate();
const NOW = at('2026-12-01T10:00');
const START = at('2026-12-07T10:00');
const MIN = 60_000;
const HOUR = 60 * MIN;
const later = (min: number) => new Date(NOW.getTime() + min * MIN);
const before = (ms: number) => new Date(START.getTime() - ms);
const customer = { name: 'Maria Silva', phone: '11999990000', email: 'maria@example.com' };
let gateway: FakeGateway, sent: Mail[], cut: number, ana: number;

beforeEach(async () => {
  await resetDb();
  gateway = new FakeGateway();
  sent = [];
  const category = await db.category.create({ data: { name: 'Cabelo' } });
  cut = (await db.service.create({ data: { categoryId: category.id, name: 'Corte', description: '', durationMin: 60, priceCents: 8000 } })).id;
  ana = (
    await db.professional.create({
      data: { name: 'Ana', services: { create: { serviceId: cut } }, shifts: { create: { weekday: 1, startMin: 540, endMin: 1080 } } },
    })
  ).id;
});

const book = (startsAt = START, now = NOW) =>
  reserve(db, { serviceId: cut, professionalId: ana, startsAt, customer, policyVersion: 'v', now });
const statusOf = async (id: string) => (await db.booking.findUniqueOrThrow({ where: { id } })).status;
const outbox = (kind: string) => db.outbox.findMany({ where: { kind } });
const run = (now: Date) =>
  runOutbox(db, { mailer: { send: async (m) => void sent.push(m) }, gateway, appUrl: 'http://localhost:3000' }, now);

/** Reserva, inicia o pagamento e o provedor registra o resultado, mas a notificação se perde. */
async function paidSilently(over: Partial<ProviderPayment> = {}) {
  const { id } = await book();
  await startPayment(db, gateway, { bookingId: id, appUrl: 'http://localhost:3000', now: NOW });
  await db.payment.updateMany({ data: { createdAt: NOW } });
  const payment = await db.payment.findUniqueOrThrow({ where: { bookingId: id } });
  gateway.put({ providerId: '500', reference: payment.id, status: 'approved', amountCents: 8000, currency: 'BRL', ...over });
  return { id, paymentId: payment.id };
}

describe('reconcile', () => {
  it('confirms a payment whose notification was lost', async () => {
    const { id } = await paidSilently();
    await reconcile(db, gateway, later(2));
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await outbox('email.confirmation')).toHaveLength(1);
  });
  it('two simultaneous runs produce one confirmation', async () => {
    const { id } = await paidSilently();
    await Promise.all([reconcile(db, gateway, later(2)), reconcile(db, gateway, later(2))]);
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await outbox('email.confirmation')).toHaveLength(1);
  });
  it('refunds when the lost payment is found too late', async () => {
    const { id } = await paidSilently();
    await book(START, later(31));
    await reconcile(db, gateway, later(45));
    expect(await statusOf(id)).not.toBe('CONFIRMED');
    expect(await outbox('refund')).toHaveLength(1);
  });
  it('finds an approval after a rejection', async () => {
    const { id, paymentId } = await paidSilently({ status: 'rejected' });
    await settlePayment(db, gateway, '500', NOW);
    gateway.put({ providerId: '501', reference: paymentId, status: 'approved', amountCents: 8000, currency: 'BRL' });
    await reconcile(db, gateway, later(2));
    expect(await statusOf(id)).toBe('CONFIRMED');
  });
  it('finds a second payment of a confirmed booking', async () => {
    const { paymentId } = await paidSilently();
    await settlePayment(db, gateway, '500', NOW);
    gateway.put({ providerId: '501', reference: paymentId, status: 'approved', amountCents: 8000, currency: 'BRL' });
    await reconcile(db, gateway, later(6 * 60));
    expect(await outbox('refund')).toMatchObject([{ dedupeKey: 'refund:501' }]);
  });
  it('asks the provider less often as time passes, and stops after 3 days', async () => {
    await paidSilently({ status: 'pending' });
    let calls = 0;
    const original = gateway.findByReference.bind(gateway);
    gateway.findByReference = (reference) => (calls++, original(reference));
    for (let min = 0; min < 60; min++) await reconcile(db, gateway, later(min));
    expect(calls).toBeGreaterThanOrEqual(20);
    expect(calls).toBeLessThanOrEqual(30);
    calls = 0;
    for (let min = 60; min < 180; min++) await reconcile(db, gateway, later(min));
    expect(calls).toBeLessThanOrEqual(5);
    calls = 0;
    await reconcile(db, gateway, later(3 * 24 * 60 + 1));
    expect(calls).toBe(0);
  });
  it('one failure does not stop the others', async () => {
    const { id: first } = await paidSilently();
    const { id: second } = await book(at('2026-12-07T14:00'));
    await startPayment(db, gateway, { bookingId: second, appUrl: 'http://localhost:3000', now: NOW });
    await db.payment.updateMany({ data: { createdAt: NOW } });
    const payment = await db.payment.findUniqueOrThrow({ where: { bookingId: second } });
    gateway.put({ providerId: '600', reference: payment.id, status: 'approved', amountCents: 8000, currency: 'BRL' });
    const original = gateway.findByReference.bind(gateway);
    gateway.findByReference = async (reference) => {
      if (reference !== payment.id) throw new Error('fora do ar');
      return original(reference);
    };
    await reconcile(db, gateway, later(2));
    expect(await statusOf(second)).toBe('CONFIRMED');
    expect(await statusOf(first)).toBe('RESERVED');
  });
});

describe('notifications about an unknown payment', () => {
  it('wait longer each time, stop after 10 attempts and alert once', async () => {
    await db.paymentEvent.create({ data: { eventKey: 'a', providerId: '404', nextAttempt: NOW } });
    let calls = 0;
    gateway.getPayment = async () => (calls++, null);
    await processEvents(db, gateway, NOW);
    await processEvents(db, gateway, NOW);
    expect(calls).toBe(1);
    for (let i = 1; i < 40; i++) await processEvents(db, gateway, later(i * 24 * 60));
    expect(calls).toBe(10);
    expect(await db.alert.findMany()).toMatchObject([{ kind: 'payment.event_failed' }]);
  });
});

describe('reminders', () => {
  const confirm = async (now = NOW) => {
    const { id } = await book(START, now);
    await db.booking.update({ where: { id }, data: { status: 'CONFIRMED' } });
    return id;
  };
  const remind = (now: Date) => queueReminders(db, now);

  it('is queued from exactly 24h before, not earlier', async () => {
    await confirm();
    await remind(before(24 * HOUR + 1));
    expect(await outbox('email.reminder')).toHaveLength(0);
    await remind(before(24 * HOUR));
    expect(await outbox('email.reminder')).toHaveLength(1);
  });
  it('is sent once, whatever the number of runs', async () => {
    await confirm();
    await Promise.all(Array.from({ length: 10 }, () => remind(before(23 * HOUR))));
    await Promise.all(Array.from({ length: 5 }, () => run(before(23 * HOUR))));
    await remind(before(22 * HOUR));
    await run(before(22 * HOUR));
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toMatch(/amanhã|lembrete/i);
    expect(sent[0]!.text).toContain('10:00');
  });
  it('does not apply to who booked with less than 24h of notice', async () => {
    await confirm(before(24 * HOUR - 1));
    await remind(before(20 * HOUR));
    expect(await outbox('email.reminder')).toHaveLength(0);
  });
  it('is not sent after the start', async () => {
    await confirm();
    await remind(START);
    expect(await outbox('email.reminder')).toHaveLength(0);
  });
  it.each(['RESERVED', 'EXPIRED', 'CANCELED', 'COMPLETED', 'NO_SHOW'] as const)('does not apply to %s', async (status) => {
    const id = await confirm();
    await db.booking.update({ where: { id }, data: { status } });
    await remind(before(23 * HOUR));
    expect(await outbox('email.reminder')).toHaveLength(0);
  });
  it('is dropped if canceled before being sent', async () => {
    const id = await confirm();
    await remind(before(24 * HOUR));
    await cancelBooking(db, { bookingId: id, by: 'salon', now: before(23 * HOUR) });
    await run(before(23 * HOUR));
    expect(sent.filter((m) => /lembrete/i.test(m.subject))).toHaveLength(0);
  });
  it('follows the new time when rescheduled', async () => {
    const id = await confirm();
    await remind(before(24 * HOUR));
    await reschedule(db, { bookingId: id, startsAt: at('2026-12-14T10:00'), now: before(24 * HOUR), expectLate: false });
    await run(before(24 * HOUR));
    expect(sent.filter((m) => /lembrete/i.test(m.subject))).toHaveLength(0);
    await remind(at('2026-12-13T10:00'));
    await run(at('2026-12-13T10:00'));
    expect(sent.filter((m) => /lembrete/i.test(m.subject))).toHaveLength(1);
  });
  it('does not repeat what the rescheduling e-mail has just said', async () => {
    const id = await confirm();
    await reschedule(db, { bookingId: id, startsAt: at('2026-12-07T09:00'), now: before(24 * HOUR), expectLate: false });
    await remind(before(22 * HOUR));
    expect(await outbox('email.reminder')).toHaveLength(0);
  });
});

describe('clean up', () => {
  it('removes ended sessions, old attempts and old counters, and nothing else', async () => {
    const { id: userId } = await db.adminUser.create({ data: { email: 'a@example.com', passwordHash: 'x' } });
    await db.adminSession.create({ data: { hash: 'velha', userId, expiresAt: NOW } });
    await db.adminSession.create({ data: { hash: 'viva', userId, expiresAt: later(1) } });
    await db.loginAttempt.create({ data: { email: 'a', ip: '1', at: later(-24 * 60) } });
    await db.loginAttempt.create({ data: { email: 'a', ip: '1', at: later(-14) } });
    await db.rateCounter.create({ data: { key: 'velho', count: 1, expiresAt: NOW } });
    await db.rateCounter.create({ data: { key: 'vivo', count: 1, expiresAt: later(1) } });
    const { id } = await book();
    await cleanUp(db, NOW);
    expect(await db.adminSession.findMany()).toMatchObject([{ hash: 'viva' }]);
    expect(await db.loginAttempt.count()).toBe(1);
    expect(await db.rateCounter.findMany()).toMatchObject([{ key: 'vivo' }]);
    expect(await statusOf(id)).toBe('RESERVED');
  });
  it('removes management links that expired, and keeps the others', async () => {
    const { id: past } = await book(at('2026-11-23T10:00'), at('2026-11-20T10:00'));
    const { id: future } = await book();
    await db.manageToken.create({ data: { hash: 'a'.repeat(64), bookingId: past } });
    await db.manageToken.create({ data: { hash: 'b'.repeat(64), bookingId: future } });
    await cleanUp(db, at('2026-11-30T11:00'));
    expect(await db.manageToken.count()).toBe(2);
    await cleanUp(db, at('2026-11-30T11:01'));
    expect(await db.manageToken.findMany()).toMatchObject([{ hash: 'b'.repeat(64) }]);
  });
});

describe('rate limit', () => {
  it('never allows more than the limit, even simultaneously', async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => allow(db, 'x', 5, NOW)));
    expect(results.filter(Boolean).length).toBeLessThanOrEqual(5);
    expect(await allow(db, 'x', 5, NOW)).toBe(false);
  });
  it('allows exactly the limit in sequence and starts again in the next hour', async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 7; i++) results.push(await allow(db, 'x', 5, NOW));
    expect(results).toEqual([true, true, true, true, true, false, false]);
    expect(await allow(db, 'x', 5, later(60))).toBe(true);
  });
  it('does not mix different keys nor store the e-mail', async () => {
    for (let i = 0; i < 5; i++) await allow(db, 'email:maria@example.com', 5, NOW);
    expect(await allow(db, 'email:outra@example.com', 5, NOW)).toBe(true);
    expect(JSON.stringify(await db.rateCounter.findMany())).not.toContain('maria');
  });

  const submit = (index: number, over: { email?: string; ip?: string } = {}) => {
    const form = new FormData();
    const startsAt = new Date(at('2026-12-07T09:00').getTime() + (index % 9) * HOUR + Math.floor(index / 9) * 7 * 24 * HOUR);
    const fields = {
      serviceId: String(cut), professional: String(ana), startsAt: startsAt.toISOString(),
      name: 'Maria', phone: '11999990000', email: over.email ?? 'maria@example.com', policy: 'on',
    };
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    return submitReservation(db, form, NOW, over.ip ?? '10.0.0.1');
  };
  it('one person cannot hold more than 5 times per hour', async () => {
    for (let i = 0; i < 5; i++) expect(await submit(i, { ip: `10.0.1.${i}` })).toMatchObject({ ok: true });
    expect(await submit(5, { ip: '10.0.1.9' })).toMatchObject({ ok: false, errors: { slot: expect.stringContaining('Muitas') } });
    expect(await db.booking.count()).toBe(5);
    expect(await submit(5, { email: 'outra@example.com' })).toMatchObject({ ok: true });
  });
  it('one address cannot hold more than 20 times per hour with invented e-mails', async () => {
    for (let i = 0; i < 20; i++) expect(await submit(i, { email: `u${i}@example.com` })).toMatchObject({ ok: true });
    expect(await submit(20, { email: 'u20@example.com' })).toMatchObject({ ok: false });
    expect(await submit(20, { email: 'u20@example.com', ip: '10.0.0.2' })).toMatchObject({ ok: true });
  });
});
