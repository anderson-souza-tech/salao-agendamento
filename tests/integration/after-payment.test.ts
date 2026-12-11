import { createHash } from 'node:crypto';
import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeGateway } from '@/integrations/payments/fake';
import type { Mail } from '@/integrations/email';
import { runOutbox } from '@/jobs/outbox';
import { cancelBooking, CancelError } from '@/services/cancel';
import { findByToken } from '@/services/manageToken';
import { getRescheduleWeek, reschedule, RescheduleError } from '@/services/reschedule';
import { reserve, SlotUnavailableError } from '@/services/reserve';
import { settlePayment } from '@/services/settlePayment';
import { startPayment } from '@/services/startPayment';
import { db, resetDb } from './setup';

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'America/Sao_Paulo' }).toJSDate();
const NOW = at('2026-12-01T10:00');
const START = at('2026-12-07T10:00');
const DAY = 24 * 60 * 60_000;
const beforeStart = (ms: number) => new Date(START.getTime() - ms);
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const customer = { name: 'Maria Silva', phone: '11999990000', email: 'maria@example.com' };
const APP = 'http://localhost:3000';

let gateway: FakeGateway, sent: Mail[], failMail: boolean, nextId: number;
let cut: number, ana: number;

beforeEach(async () => {
  await resetDb();
  gateway = new FakeGateway();
  sent = [];
  failMail = false;
  nextId = 500;
  const category = await db.category.create({ data: { name: 'Cabelo' } });
  cut = (await db.service.create({ data: { categoryId: category.id, name: 'Corte', description: '', durationMin: 60, priceCents: 8000 } })).id;
  ana = (
    await db.professional.create({
      data: { name: 'Ana', services: { create: { serviceId: cut } }, shifts: { create: { weekday: 1, startMin: 540, endMin: 1080 } } },
    })
  ).id;
});

const mailer = {
  send: async (mail: Mail) => {
    if (failMail) throw new Error('smtp fora do ar');
    sent.push(mail);
  },
};
const run = (now = NOW) => runOutbox(db, { mailer, gateway, appUrl: APP }, now);
const book = (startsAt = START, now = NOW) =>
  reserve(db, { serviceId: cut, professionalId: ana, startsAt, customer, policyVersion: 'v', now });

async function confirmed(startsAt = START) {
  const booking = await book(startsAt);
  await startPayment(db, gateway, { bookingId: booking.id, appUrl: APP, now: NOW });
  const payment = await db.payment.findUniqueOrThrow({ where: { bookingId: booking.id } });
  const providerId = String(nextId++);
  gateway.put({ providerId, reference: payment.id, status: 'approved', amountCents: 8000, currency: 'BRL' });
  await settlePayment(db, gateway, providerId, NOW);
  return booking.id;
}
const bookingOf = (id: string) => db.booking.findUniqueOrThrow({ where: { id }, include: { payment: true, blocks: true } });
const tokenIn = (mail: Mail) => /\/agendamento\/([\w-]+)/.exec(mail.text)![1]!;
const outbox = (kind: string) => db.outbox.findMany({ where: { kind } });

describe('outbox: confirmation e-mail', () => {
  it('sends one e-mail with everything the spec asks for', async () => {
    await confirmed();
    await run();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe(customer.email);
    for (const piece of ['Corte', 'Ana', '7 de dezembro', '10:00', 'R$', '80,00', 'Endereço', `${APP}/agendamento/`]) {
      expect(sent[0]!.text).toContain(piece);
    }
  });
  it('sends once however many times and workers run', async () => {
    await confirmed();
    await Promise.all(Array.from({ length: 10 }, () => run()));
    await run(later(60));
    expect(sent).toHaveLength(1);
  });
  it('keeps the booking and tries again later when the e-mail fails', async () => {
    const id = await confirmed();
    failMail = true;
    await run();
    expect((await bookingOf(id)).status).toBe('CONFIRMED');
    failMail = false;
    await run();
    expect(sent).toHaveLength(0);
    await run(later(10));
    expect(sent).toHaveLength(1);
  });
  it('stores no personal data nor message of the error', async () => {
    await confirmed();
    failMail = true;
    await run();
    const [row] = await outbox('email.confirmation');
    expect(row!.lastError).toBe('Error');
    expect(JSON.stringify(row!.payload)).not.toMatch(/maria/i);
  });
  it('alerts after 5 failures and gives up on an e-mail after 10', async () => {
    await confirmed();
    failMail = true;
    for (let i = 0; i < 4; i++) await run(later(600 * i));
    expect(await db.alert.count({ where: { kind: 'email.failed' } })).toBe(0);
    for (let i = 4; i < 20; i++) await run(later(600 * i));
    expect(await db.alert.count({ where: { kind: 'email.failed' } })).toBe(1);
    expect((await outbox('email.confirmation'))[0]!.attempts).toBe(10);
  });
  it('one failure does not stop the others', async () => {
    await confirmed();
    await db.outbox.create({ data: { dedupeKey: 'x', kind: 'desconhecido', payload: {} } });
    await run();
    expect(sent).toHaveLength(1);
  });
  it('does not send again while another worker is still sending', async () => {
    await confirmed();
    let release = () => {};
    const gate = new Promise<void>((done) => (release = done));
    let started = () => {};
    const sending = new Promise<void>((done) => (started = done));
    const slow = {
      send: async (mail: Mail) => {
        started();
        await gate;
        sent.push(mail);
      },
    };
    const first = runOutbox(db, { mailer: slow, gateway, appUrl: APP }, NOW);
    await sending;
    await run(later(4));
    expect(sent).toHaveLength(0);
    release();
    await first;
    expect(sent).toHaveLength(1);
  });
  it('recovers an item abandoned by a worker that crashed', async () => {
    await confirmed();
    await db.outbox.updateMany({ data: { attempts: 1, nextAttempt: later(5) } });
    await run(later(4));
    expect(sent).toHaveLength(0);
    await run(later(5));
    expect(sent).toHaveLength(1);
  });
});

describe('manage token', () => {
  it('opens only its own booking', async () => {
    const first = await confirmed();
    const second = await confirmed(at('2026-12-07T14:00'));
    await run();
    const ids = await Promise.all(sent.map(async (mail) => (await findByToken(db, tokenIn(mail), NOW))?.id));
    expect(ids.sort()).toEqual([first, second].sort());
  });
  it('has at least 128 random bits and only its hash is stored', async () => {
    await confirmed();
    await run();
    const token = tokenIn(sent[0]!);
    expect(Buffer.from(token, 'base64url').length).toBeGreaterThanOrEqual(16);
    const rows = await db.manageToken.findMany();
    expect(rows).toMatchObject([{ hash: createHash('sha256').update(token).digest('hex') }]);
    expect(JSON.stringify(await db.outbox.findMany())).not.toContain(token);
  });
  it('keeps the link of a message that was delivered but reported as failed', async () => {
    await confirmed();
    failMail = true;
    const delivered: Mail[] = [];
    const flaky = {
      send: async (mail: Mail) => {
        delivered.push(mail);
        throw new Error('timeout');
      },
    };
    await runOutbox(db, { mailer: flaky, gateway, appUrl: APP }, NOW);
    failMail = false;
    await run(later(10));
    expect(await findByToken(db, tokenIn(delivered[0]!), NOW)).not.toBeNull();
    expect(await findByToken(db, tokenIn(sent[0]!), NOW)).not.toBeNull();
  });
  it.each(['', 'abc', 'a'.repeat(43), "' OR 1=1 --", '../../etc'])('refuses "%s"', async (token) => {
    await confirmed();
    await run();
    expect(await findByToken(db, token, NOW)).toBeNull();
  });
  it('expires 7 days after the end of the booking', async () => {
    await confirmed();
    await run();
    const token = tokenIn(sent[0]!);
    const end = START.getTime() + 60 * 60_000;
    expect(await findByToken(db, token, new Date(end + 7 * DAY))).not.toBeNull();
    expect(await findByToken(db, token, new Date(end + 7 * DAY + 1))).toBeNull();
  });
  it('follows the new time after a reschedule', async () => {
    const id = await confirmed();
    await run();
    const token = tokenIn(sent[0]!);
    const moved = at('2026-12-14T10:00');
    await reschedule(db, { bookingId: id, startsAt: moved, now: NOW, expectLate: false });
    expect(await findByToken(db, token, new Date(START.getTime() + 8 * DAY))).not.toBeNull();
    expect(await findByToken(db, token, new Date(moved.getTime() + 60 * 60_000 + 7 * DAY + 1))).toBeNull();
  });
  it('does not accept the hash in place of the token', async () => {
    await confirmed();
    await run();
    expect(await findByToken(db, (await db.manageToken.findFirstOrThrow()).hash, NOW)).toBeNull();
  });
});

describe('cancel by the customer', () => {
  const cancel = (id: string, now: Date, expectRefund = true) => cancelBooking(db, { bookingId: id, by: 'customer', expectRefund, now });

  it('at exactly 24h: cancels, frees the time and queues one refund', async () => {
    const id = await confirmed();
    expect(await cancel(id, beforeStart(DAY))).toEqual({ refund: true });
    const booking = await bookingOf(id);
    expect(booking).toMatchObject({ status: 'CANCELED', blocks: [], payment: { status: 'REFUND_PENDING' } });
    expect(await outbox('refund')).toHaveLength(1);
    await expect(book(START, beforeStart(DAY))).resolves.toBeDefined();
  });
  it('one second later: cancels without refund', async () => {
    const id = await confirmed();
    expect(await cancel(id, beforeStart(DAY - 1000), false)).toEqual({ refund: false });
    expect(await bookingOf(id)).toMatchObject({ status: 'CANCELED', blocks: [], payment: { status: 'APPROVED' } });
    expect(await outbox('refund')).toHaveLength(0);
  });
  it('stops when the refund the customer saw is no longer due', async () => {
    const id = await confirmed();
    await expect(cancel(id, beforeStart(DAY - 1), true)).rejects.toMatchObject({ reason: 'refund_changed' });
    expect((await bookingOf(id)).status).toBe('CONFIRMED');
  });
  it('10 simultaneous cancellations produce one refund and one e-mail', async () => {
    const id = await confirmed();
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => cancel(id, NOW)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.every((r) => r.status === 'fulfilled' || r.reason instanceof CancelError)).toBe(true);
    expect(await outbox('refund')).toHaveLength(1);
    expect(await outbox('email.canceled')).toHaveLength(1);
  });
  it.each(['RESERVED', 'EXPIRED', 'CANCELED', 'COMPLETED', 'NO_SHOW'] as const)('refuses a booking that is %s', async (status) => {
    const id = await confirmed();
    await db.booking.update({ where: { id }, data: { status } });
    await expect(cancel(id, NOW)).rejects.toMatchObject({ reason: 'not_allowed' });
    expect(await outbox('refund')).toHaveLength(0);
  });
  it('refuses after the appointment has started', async () => {
    const id = await confirmed();
    await expect(cancel(id, START, false)).rejects.toMatchObject({ reason: 'not_allowed' });
  });
  it('does not refund again what was already returned', async () => {
    const id = await confirmed();
    await db.payment.updateMany({ data: { status: 'REFUNDED' } });
    await cancel(id, NOW);
    expect(await bookingOf(id)).toMatchObject({ status: 'CANCELED', payment: { status: 'REFUNDED' } });
    expect(await outbox('refund')).toHaveLength(0);
  });
});

describe('cancel by the salon', () => {
  it('always refunds, even one minute before', async () => {
    const id = await confirmed();
    expect(await cancelBooking(db, { bookingId: id, by: 'salon', now: beforeStart(60_000) })).toEqual({ refund: true });
    expect(await outbox('refund')).toHaveLength(1);
  });
  it('still refunds after the start, when the salon could not attend', async () => {
    const id = await confirmed();
    expect(await cancelBooking(db, { bookingId: id, by: 'salon', now: new Date(START.getTime() + 60_000) })).toEqual({ refund: true });
  });
});

describe('refund execution', () => {
  const canceled = async () => {
    const id = await confirmed();
    await run();
    await cancelBooking(db, { bookingId: id, by: 'customer', expectRefund: true, now: NOW });
    sent.length = 0;
    return id;
  };

  it('refunds once and tells the customer', async () => {
    const id = await canceled();
    await Promise.all(Array.from({ length: 10 }, () => run()));
    expect(gateway.refunds.size).toBe(1);
    expect((await bookingOf(id)).payment?.status).toBe('REFUNDED');
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toMatch(/devolvido|reembolso/i);
  });
  it('shows the failure, keeps trying and clears the alert when it works', async () => {
    const id = await canceled();
    const original = gateway.refund.bind(gateway);
    gateway.refund = () => Promise.reject(new Error('saldo insuficiente'));
    await run();
    expect((await bookingOf(id)).payment?.status).toBe('REFUND_FAILED');
    expect(await db.alert.findMany({ where: { kind: 'refund.failed', resolvedAt: null } })).toHaveLength(1);
    for (let i = 1; i < 15; i++) await run(later(600 * i));
    gateway.refund = original;
    await run(later(600 * 20));
    expect((await bookingOf(id)).payment?.status).toBe('REFUNDED');
    expect(await db.alert.count({ where: { kind: 'refund.failed', resolvedAt: null } })).toBe(0);
  });
  it('does not refund again when the answer was lost', async () => {
    const id = await canceled();
    const original = gateway.refund.bind(gateway);
    let calls = 0;
    gateway.refund = async (...args) => {
      calls++;
      await original(...args);
      throw new Error('timeout');
    };
    await run();
    await run(later(600));
    expect(calls).toBe(1);
    expect((await bookingOf(id)).payment?.status).toBe('REFUNDED');
  });
  it('never refunds a payment the provider does not know', async () => {
    const id = await canceled();
    gateway.getPayment = async () => null;
    await run();
    expect(gateway.refunds.size).toBe(0);
    expect((await bookingOf(id)).payment?.status).toBe('REFUND_FAILED');
  });
  it('returns a divergent payment, resolves its alert and still accepts the right one', async () => {
    const { id } = await book();
    await startPayment(db, gateway, { bookingId: id, appUrl: APP, now: NOW });
    const payment = await db.payment.findUniqueOrThrow({ where: { bookingId: id } });
    gateway.put({ providerId: '700', reference: payment.id, status: 'approved', amountCents: 7999, currency: 'BRL' });
    await settlePayment(db, gateway, '700', NOW);
    await run();
    expect((await gateway.getPayment('700'))?.status).toBe('refunded');
    // O provedor também avisa da devolução: isso não pode fechar o nosso pagamento.
    await settlePayment(db, gateway, '700', NOW);
    expect(await bookingOf(id)).toMatchObject({ status: 'RESERVED', payment: { status: 'PENDING', providerId: null } });
    expect(await db.alert.findMany({ where: { resolvedAt: null } })).toHaveLength(0);

    gateway.put({ providerId: '701', reference: payment.id, status: 'approved', amountCents: 8000, currency: 'BRL' });
    await settlePayment(db, gateway, '701', NOW);
    expect(await bookingOf(id)).toMatchObject({ status: 'CONFIRMED', payment: { status: 'APPROVED', providerId: '701' } });
  });
  it('keeps the divergence alert open while the refund fails', async () => {
    const { id } = await book();
    await startPayment(db, gateway, { bookingId: id, appUrl: APP, now: NOW });
    const payment = await db.payment.findUniqueOrThrow({ where: { bookingId: id } });
    gateway.put({ providerId: '700', reference: payment.id, status: 'approved', amountCents: 7999, currency: 'BRL' });
    await settlePayment(db, gateway, '700', NOW);
    gateway.refund = async () => {
      throw new Error('sem saldo');
    };
    await run();
    const open = await db.alert.findMany({ where: { resolvedAt: null }, orderBy: { kind: 'asc' } });
    expect(open.map((alert) => alert.kind)).toEqual(['payment.mismatch', 'refund.failed']);
  });
  it('returning a duplicate payment keeps the valid one', async () => {
    const id = await confirmed();
    const payment = (await bookingOf(id)).payment!;
    gateway.put({ providerId: '900', reference: payment.id, status: 'approved', amountCents: 8000, currency: 'BRL' });
    await settlePayment(db, gateway, '900', NOW);
    await run();
    expect((await gateway.getPayment('900'))?.status).toBe('refunded');
    expect((await gateway.getPayment('500'))?.status).toBe('approved');
    expect(await bookingOf(id)).toMatchObject({ status: 'CONFIRMED', payment: { status: 'APPROVED' } });
  });
});

describe('reschedule', () => {
  const NEW = at('2026-12-07T14:00');
  const move = (id: string, startsAt = NEW, now = NOW, expectLate = false) => reschedule(db, { bookingId: id, startsAt, now, expectLate });
  const LATER = at('2026-12-14T10:00');

  it('moves the booking, frees the old time, keeps price and payment', async () => {
    const id = await confirmed();
    await move(id);
    const booking = await bookingOf(id);
    expect(booking).toMatchObject({ status: 'CONFIRMED', startsAt: NEW, endsAt: at('2026-12-07T15:00'), priceCents: 8000 });
    expect(booking.blocks).toHaveLength(4);
    expect(booking.payment?.status).toBe('APPROVED');
    await expect(book()).resolves.toBeDefined();
    await run();
    expect(sent.at(-1)!.text).toContain('14:00');
  });
  it('may overlap its own old time', async () => {
    const id = await confirmed();
    await move(id, at('2026-12-07T10:30'));
    expect((await bookingOf(id)).blocks).toHaveLength(4);
  });
  it('at exactly 24h: a normal reschedule that keeps the refund', async () => {
    const id = await confirmed();
    await move(id, LATER, beforeStart(DAY));
    expect((await bookingOf(id)).lateRescheduledAt).toBeNull();
    await expect(move(id, at('2026-12-14T11:00'), beforeStart(DAY))).resolves.toBeUndefined();
    expect(await cancelBooking(db, { bookingId: id, by: 'customer', expectRefund: true, now: beforeStart(DAY) })).toEqual({ refund: true });
  });
  it('less than 24h: one late reschedule, then no refund and no new reschedule', async () => {
    const id = await confirmed();
    const now = beforeStart(DAY - 1);
    await move(id, LATER, now, true);
    expect(await bookingOf(id)).toMatchObject({ startsAt: LATER, lateRescheduledAt: now, payment: { status: 'APPROVED' } });
    await expect(move(id, at('2026-12-14T11:00'), now, true)).rejects.toMatchObject({ reason: 'not_allowed' });
    await expect(move(id, at('2026-12-14T11:00'), now, false)).rejects.toMatchObject({ reason: 'not_allowed' });
    await expect(cancelBooking(db, { bookingId: id, by: 'customer', expectRefund: true, now })).rejects.toMatchObject({
      reason: 'refund_changed',
    });
    expect(await cancelBooking(db, { bookingId: id, by: 'customer', expectRefund: false, now })).toEqual({ refund: false });
    expect(await bookingOf(id)).toMatchObject({ status: 'CANCELED', payment: { status: 'APPROVED' } });
    expect(await outbox('refund')).toHaveLength(0);
  });
  it('the e-mail after a late reschedule promises no refund and no new reschedule', async () => {
    const id = await confirmed();
    await move(id, LATER, beforeStart(DAY), false);
    await run();
    expect(sent.at(-1)!.text).toContain('você pode remarcar ou cancelar com reembolso integral');
    const otherStart = at('2026-12-07T14:00');
    const other = await confirmed(otherStart);
    await move(other, at('2026-12-14T14:00'), new Date(otherStart.getTime() - DAY + 1), true);
    await run();
    const text = sent.at(-1)!.text;
    expect(text).toContain('não pode ser remarcado de novo nem cancelado com reembolso');
    expect(text).not.toContain('reembolso integral');
    expect(text).not.toContain('remarcar uma única vez');
  });
  it('the salon still refunds a late-rescheduled booking', async () => {
    const id = await confirmed();
    await move(id, LATER, beforeStart(DAY - 1), true);
    expect(await cancelBooking(db, { bookingId: id, by: 'salon', now: beforeStart(DAY - 1) })).toEqual({ refund: true });
    expect(await outbox('refund')).toHaveLength(1);
  });
  it('stops when the screen did not warn that the reschedule is late', async () => {
    const id = await confirmed();
    await expect(move(id, LATER, beforeStart(DAY - 1), false)).rejects.toMatchObject({ reason: 'late_changed' });
    expect(await bookingOf(id)).toMatchObject({ startsAt: START, lateRescheduledAt: null });
  });
  it('stops when the screen warned of a late reschedule that is no longer late', async () => {
    const id = await confirmed();
    await expect(move(id, LATER, beforeStart(DAY), true)).rejects.toMatchObject({ reason: 'late_changed' });
    expect((await bookingOf(id)).startsAt).toEqual(START);
  });
  it('refuses at the start time', async () => {
    const id = await confirmed();
    await expect(move(id, LATER, START, true)).rejects.toMatchObject({ reason: 'not_allowed' });
  });
  it('keeps the old time untouched when the new one is taken', async () => {
    const id = await confirmed();
    await book(NEW);
    await expect(move(id)).rejects.toBeInstanceOf(SlotUnavailableError);
    const booking = await bookingOf(id);
    expect(booking.startsAt).toEqual(START);
    expect(booking.blocks.map((b) => b.startsAt)[0]).toEqual(START);
    expect(await outbox('email.rescheduled')).toHaveLength(0);
  });
  it('takes a time whose hold has expired', async () => {
    const id = await confirmed();
    await book(NEW);
    await move(id, NEW, later(31));
    expect((await bookingOf(id)).startsAt).toEqual(NEW);
  });
  it.each(['2026-12-07T08:00', '2026-12-07T17:15', '2026-12-08T10:00', '2026-12-07T14:07', '2027-03-01T10:00'])('refuses %s', async (iso) => {
    const id = await confirmed();
    await expect(move(id, at(iso))).rejects.toBeInstanceOf(SlotUnavailableError);
    expect((await bookingOf(id)).startsAt).toEqual(START);
  });
  it('refuses a time off', async () => {
    const id = await confirmed();
    await db.timeOff.create({ data: { professionalId: ana, startsAt: at('2026-12-07T13:00'), endsAt: at('2026-12-07T18:00') } });
    await expect(move(id)).rejects.toBeInstanceOf(SlotUnavailableError);
  });
  it.each(['RESERVED', 'EXPIRED', 'CANCELED', 'COMPLETED', 'NO_SHOW'] as const)('refuses a booking that is %s', async (status) => {
    const id = await confirmed();
    await db.booking.update({ where: { id }, data: { status } });
    await expect(move(id)).rejects.toBeInstanceOf(RescheduleError);
  });
  it('keeps the original duration when the service changes', async () => {
    const id = await confirmed();
    await db.service.update({ where: { id: cut }, data: { durationMin: 30, priceCents: 9900 } });
    await move(id);
    expect(await bookingOf(id)).toMatchObject({ endsAt: at('2026-12-07T15:00'), priceCents: 8000 });
  });
  it('exactly one wins when two customers and 20 new ones want the same time', async () => {
    const first = await confirmed();
    const second = await confirmed(at('2026-12-07T12:00'));
    const attempts = [move(first), move(second), ...Array.from({ length: 20 }, () => book(NEW))];
    const results = await Promise.allSettled(attempts);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.every((r) => r.status === 'fulfilled' || r.reason instanceof SlotUnavailableError)).toBe(true);
    expect(await db.bookingBlock.count({ where: { startsAt: NEW } })).toBe(1);
    expect((await bookingOf(first)).blocks).toHaveLength(4);
    expect((await bookingOf(second)).blocks).toHaveLength(4);
  });
  it('cancel and reschedule at the same time never leave a busy time behind', async () => {
    const id = await confirmed();
    await Promise.allSettled([move(id), cancelBooking(db, { bookingId: id, by: 'customer', expectRefund: true, now: NOW })]);
    const booking = await bookingOf(id);
    expect(booking.status).toBe('CANCELED');
    expect(booking.blocks).toHaveLength(0);
  });
  it('waits for whoever holds the professional before deciding', async () => {
    const id = await confirmed();
    let moving: Promise<unknown> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Professional WHERE id = ${ana} FOR UPDATE`;
      await tx.timeOff.create({ data: { professionalId: ana, startsAt: at('2026-12-07T13:00'), endsAt: at('2026-12-07T18:00') } });
      moving = move(id).catch((error: unknown) => error);
      expect(await Promise.race([moving, new Promise((done) => setTimeout(done, 500, 'waiting'))])).toBe('waiting');
    });
    expect(await moving).toBeInstanceOf(SlotUnavailableError);
  });
  it('lists free times counting its own as free', async () => {
    const id = await confirmed();
    await book(NEW);
    const [monday] = await getRescheduleWeek(db, id, '2026-12-07', NOW);
    const times = monday!.slots.map((s) => DateTime.fromJSDate(s, { zone: 'America/Sao_Paulo' }).toFormat('HH:mm'));
    expect(times).toContain('10:30');
    expect(times).not.toContain('14:00');
    expect(times).not.toContain('10:00');
  });
});
