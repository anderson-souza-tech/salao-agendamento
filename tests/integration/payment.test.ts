import { createHmac } from 'node:crypto';
import { DateTime } from 'luxon';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeGateway } from '@/integrations/payments/fake';
import type { ProviderPayment } from '@/integrations/payments/types';
import { expireHolds } from '@/jobs/expire';
import { processEvents } from '@/services/processEvents';
import { receiveWebhook } from '@/services/recordEvent';
import { reserve, SlotUnavailableError } from '@/services/reserve';
import { settlePayment } from '@/services/settlePayment';
import { HoldExpiredError, startPayment } from '@/services/startPayment';
import { db, resetDb } from './setup';

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'America/Sao_Paulo' }).toJSDate();
const NOW = at('2026-12-01T10:00');
const START = at('2026-12-07T10:00');
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const customer = { name: 'Cliente', phone: '11999990000', email: 'c@example.com' };
const APP = 'http://localhost:3000';

let gateway: FakeGateway;
let cut: number, ana: number;

beforeEach(async () => {
  await resetDb();
  gateway = new FakeGateway();
  const category = await db.category.create({ data: { name: 'Cabelo' } });
  cut = (await db.service.create({ data: { categoryId: category.id, name: 'Corte', description: '', durationMin: 60, priceCents: 8000 } })).id;
  ana = (
    await db.professional.create({
      data: { name: 'Ana', services: { create: { serviceId: cut } }, shifts: { create: { weekday: 1, startMin: 540, endMin: 1080 } } },
    })
  ).id;
});

const book = (now = NOW) =>
  reserve(db, { serviceId: cut, professionalId: ana, startsAt: START, customer, policyVersion: 'v', now });
const start = (bookingId: string, now = NOW) => startPayment(db, gateway, { bookingId, appUrl: APP, now });
const statusOf = async (id: string) => (await db.booking.findUniqueOrThrow({ where: { id } })).status;
const paymentOf = (bookingId: string) => db.payment.findUniqueOrThrow({ where: { bookingId } });
const outbox = (kind: string) => db.outbox.findMany({ where: { kind } });

/** Reserva, inicia o pagamento e faz o provedor registrar o resultado. */
async function paid(over: Partial<ProviderPayment> = {}) {
  const booking = await book();
  await start(booking.id);
  const payment = await paymentOf(booking.id);
  gateway.put({ providerId: '500', reference: payment.id, status: 'approved', amountCents: 8000, currency: 'BRL', ...over });
  return booking;
}
const settle = (now = NOW, id = '500') => settlePayment(db, gateway, id, now);

describe('startPayment', () => {
  it('creates the checkout with the database price and the end of the hold', async () => {
    const { id } = await book();
    expect(await start(id)).toMatch(/^http:\/\/localhost:3000\/simulador\//);
    const [checkout] = gateway.checkouts.values();
    expect(checkout).toMatchObject({ amountCents: 8000, expiresAt: later(30), returnUrl: `${APP}/reserva/${id}` });
  });
  it('creates a single checkout for 20 simultaneous clicks', async () => {
    const { id } = await book();
    let created = 0;
    const original = gateway.createCheckout.bind(gateway);
    gateway.createCheckout = async (input) => {
      created++;
      await new Promise((done) => setTimeout(done, 50));
      return original(input);
    };
    const urls = await Promise.all(Array.from({ length: 20 }, () => start(id)));
    expect(created).toBe(1);
    expect(new Set(urls).size).toBe(1);
    expect(await db.payment.count()).toBe(1);
  });
  it('can be retried after the provider fails', async () => {
    const { id } = await book();
    const original = gateway.createCheckout;
    gateway.createCheckout = () => Promise.reject(new Error('fora do ar'));
    await expect(start(id)).rejects.toThrow('fora do ar');
    gateway.createCheckout = original;
    await expect(start(id)).resolves.toBeTruthy();
  });
  it('refuses when the hold has ended', async () => {
    const { id } = await book();
    await expect(start(id, later(30))).rejects.toBeInstanceOf(HoldExpiredError);
    expect(gateway.checkouts.size).toBe(0);
  });
  it('refuses a booking that is already confirmed', async () => {
    const { id } = await paid();
    await settle();
    await expect(start(id)).rejects.toBeInstanceOf(HoldExpiredError);
  });
  it('refuses an unknown booking', async () => {
    await expect(start('00000000-0000-4000-8000-000000000000')).rejects.toBeInstanceOf(HoldExpiredError);
  });
});

describe('settlePayment: confirmation', () => {
  it('confirms, records the payment and queues one e-mail', async () => {
    const { id } = await paid();
    await settle();
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await paymentOf(id)).toMatchObject({ status: 'APPROVED', providerId: '500' });
    expect(await outbox('email.confirmation')).toHaveLength(1);
  });
  it('produces one confirmation and one e-mail for 10 simultaneous deliveries', async () => {
    const { id } = await paid();
    await Promise.all(Array.from({ length: 10 }, () => settle()));
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await outbox('email.confirmation')).toHaveLength(1);
    expect(await outbox('refund')).toHaveLength(0);
  });
  it.each([
    ['amount below', { amountCents: 7999 }],
    ['amount above', { amountCents: 8001 }],
    ['currency', { currency: 'USD' }],
  ])('does not confirm a divergent %s, alerts once and queues one refund', async (_name, over) => {
    const { id } = await paid(over);
    await settle();
    await settle();
    expect(await statusOf(id)).toBe('RESERVED');
    expect(await db.alert.findMany()).toMatchObject([{ kind: 'payment.mismatch' }]);
    expect(await outbox('email.confirmation')).toHaveLength(0);
    expect(await outbox('refund')).toMatchObject([{ payload: { providerId: '500' } }]);
    expect(await paymentOf(id)).toMatchObject({ status: 'PENDING', providerId: null });
  });
  it.each(['', 'lixo', '00000000-0000-4000-8000-000000000000'])('alerts on the unknown reference "%s"', async (reference) => {
    const { id } = await paid({ reference });
    await settle();
    expect(await statusOf(id)).toBe('RESERVED');
    expect(await db.alert.findMany()).toMatchObject([{ kind: 'payment.unknown' }]);
  });
  it('waits while the payment is pending', async () => {
    const { id } = await paid({ status: 'pending' });
    await settle();
    expect(await statusOf(id)).toBe('RESERVED');
    expect((await paymentOf(id)).status).toBe('PENDING');
  });
  it('keeps the hold on rejection and accepts a later approval', async () => {
    const { id } = await paid({ status: 'rejected' });
    await settle();
    expect((await paymentOf(id)).status).toBe('REJECTED');
    expect(await statusOf(id)).toBe('RESERVED');
    gateway.put({ providerId: '501', reference: (await paymentOf(id)).id, status: 'approved', amountCents: 8000, currency: 'BRL' });
    await settle(NOW, '501');
    expect(await statusOf(id)).toBe('CONFIRMED');
  });
  it('is not undone by a rejection that arrives later', async () => {
    const { id } = await paid();
    await settle();
    gateway.put({ providerId: '499', reference: (await paymentOf(id)).id, status: 'rejected', amountCents: 8000, currency: 'BRL' });
    await settle(NOW, '499');
    expect((await paymentOf(id)).status).toBe('APPROVED');
    expect(await statusOf(id)).toBe('CONFIRMED');
  });
  it('refunds a second approved payment for the same booking', async () => {
    const { id } = await paid();
    await settle();
    gateway.put({ providerId: '501', reference: (await paymentOf(id)).id, status: 'approved', amountCents: 8000, currency: 'BRL' });
    await settle(NOW, '501');
    await settle(NOW, '501');
    expect(await outbox('refund')).toMatchObject([{ dedupeKey: 'refund:501' }]);
    expect(await paymentOf(id)).toMatchObject({ status: 'APPROVED', providerId: '500' });
    expect(await statusOf(id)).toBe('CONFIRMED');
  });
  it('fails, to be retried, when the provider does not know the payment yet', async () => {
    await expect(settle()).rejects.toThrow(/não encontrado/);
  });
});

describe('settlePayment: late payment', () => {
  it('confirms an expired booking if the time is still free', async () => {
    const { id } = await paid();
    await expireHolds(db, later(30));
    expect(await statusOf(id)).toBe('EXPIRED');
    await settle(later(45));
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await db.bookingBlock.count({ where: { bookingId: id } })).toBe(4);
    expect(await outbox('email.confirmation')).toHaveLength(1);
  });
  it('confirms when the hold ended but nobody has cleaned it up yet', async () => {
    const { id } = await paid();
    await settle(later(45));
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await db.bookingBlock.count({ where: { bookingId: id } })).toBe(4);
  });
  it('refunds once when someone else took the time', async () => {
    const { id } = await paid();
    const other = await book(later(31));
    await settle(later(45));
    await settle(later(46));
    expect(await statusOf(id)).toBe('EXPIRED');
    expect(await statusOf(other.id)).toBe('RESERVED');
    expect((await paymentOf(id)).status).toBe('REFUND_PENDING');
    expect(await outbox('refund')).toMatchObject([{ dedupeKey: 'refund:500' }]);
    expect(await outbox('email.late_refund')).toHaveLength(1);
    expect(await outbox('email.confirmation')).toHaveLength(0);
  });
  it('takes the time back when the other hold has also expired', async () => {
    const { id } = await paid();
    const other = await book(later(31));
    await settle(later(62));
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await statusOf(other.id)).toBe('EXPIRED');
  });
  it.each([true, false])('refunds when a time off was created meanwhile (already expired: %s)', async (expired) => {
    const { id } = await paid();
    if (expired) await expireHolds(db, later(30));
    await db.timeOff.create({ data: { professionalId: ana, startsAt: START, endsAt: at('2026-12-07T12:00') } });
    await settle(later(45));
    expect(await statusOf(id)).toBe('EXPIRED');
    expect(await outbox('refund')).toHaveLength(1);
    expect(await db.bookingBlock.count()).toBe(0);
  });
  it('refunds when the appointment time has passed', async () => {
    const { id } = await paid();
    await settle(START);
    expect(await statusOf(id)).toBe('EXPIRED');
    expect(await outbox('refund')).toHaveLength(1);
  });
  it('does not refund what the provider has already returned', async () => {
    const { id } = await paid({ status: 'refunded' });
    await book(later(31));
    await settle(later(45));
    expect((await paymentOf(id)).status).toBe('REFUNDED');
    expect(await outbox('refund')).toHaveLength(0);
  });
  it('alerts when a confirmed payment is returned outside the system', async () => {
    const { id } = await paid();
    await settle();
    gateway.put({ ...(await gateway.getPayment('500'))!, status: 'refunded' });
    await settle();
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect((await paymentOf(id)).status).toBe('REFUNDED');
    expect(await db.alert.findMany()).toMatchObject([{ kind: 'payment.returned' }]);
  });
  it('refunds an approval for a canceled booking', async () => {
    const { id } = await paid();
    await db.bookingBlock.deleteMany();
    await db.booking.update({ where: { id }, data: { status: 'CANCELED' } });
    await settle();
    expect(await statusOf(id)).toBe('CANCELED');
    expect(await outbox('refund')).toHaveLength(1);
  });
  it('waits for whoever holds the professional before deciding', async () => {
    const { id } = await paid();
    let settling: Promise<unknown> | undefined;
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Professional WHERE id = ${ana} FOR UPDATE`;
      await tx.timeOff.create({ data: { professionalId: ana, startsAt: START, endsAt: at('2026-12-07T12:00') } });
      settling = settle(later(45));
      const early = await Promise.race([settling, new Promise((done) => setTimeout(done, 500, 'waiting'))]);
      expect(early).toBe('waiting');
    });
    await settling;
    expect(await statusOf(id)).toBe('EXPIRED');
    expect(await outbox('refund')).toHaveLength(1);
  });
  it('never sells twice when a late payment races with new reservations', async () => {
    for (let round = 0; round < 5; round++) {
      await db.outbox.deleteMany();
      await db.payment.deleteMany();
      await db.bookingBlock.deleteMany();
      await db.booking.deleteMany();
      const { id } = await paid();
      const attempts = Array.from({ length: 10 }, () => book(later(31)).catch((error: unknown) => error));
      const [, ...others] = await Promise.all([settle(later(31)), ...attempts]);

      const won = others.filter((r) => !(r instanceof Error));
      expect(others.every((r) => !(r instanceof Error) || r instanceof SlotUnavailableError)).toBe(true);
      const confirmed = (await statusOf(id)) === 'CONFIRMED';
      expect(won.length + (confirmed ? 1 : 0)).toBe(1);
      expect(await outbox('refund')).toHaveLength(confirmed ? 0 : 1);
      expect(await db.bookingBlock.count()).toBe(4);
    }
  });
});

describe('expireHolds', () => {
  it('frees the time exactly when the hold ends', async () => {
    const { id } = await book();
    await expireHolds(db, new Date(later(30).getTime() - 1));
    expect(await statusOf(id)).toBe('RESERVED');
    await expireHolds(db, later(30));
    expect(await statusOf(id)).toBe('EXPIRED');
    expect(await db.bookingBlock.count()).toBe(0);
  });
  it('never touches a confirmed booking', async () => {
    const { id } = await paid();
    await settle();
    await expireHolds(db, later(600));
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await db.bookingBlock.count()).toBe(4);
  });
});

describe('webhook', () => {
  const SECRET = 'chave';
  const request = (id = '500', requestId = 'req-1', over: { secret?: string; type?: string } = {}) => {
    const ts = NOW.getTime() / 1000;
    const hash = createHmac('sha256', over.secret ?? SECRET).update(`id:${id};request-id:${requestId};ts:${ts};`).digest('hex');
    return new Request(`${APP}/api/webhooks/mercadopago?data.id=${id}&type=${over.type ?? 'payment'}`, {
      method: 'POST',
      headers: { 'x-signature': `ts=${ts},v1=${hash}`, 'x-request-id': requestId },
      body: JSON.stringify({ data: { id: '999' } }),
    });
  };
  const receive = (req: Request) => receiveWebhook(db, req, SECRET, NOW);

  it('records a signed event and answers 200', async () => {
    expect(await receive(request())).toBe(200);
    expect(await db.paymentEvent.findMany()).toMatchObject([{ providerId: '500', processedAt: null }]);
  });
  it('refuses an invalid signature with 401 and writes nothing', async () => {
    expect(await receive(request('500', 'req-1', { secret: 'outra' }))).toBe(401);
    expect(await receive(new Request(`${APP}/w?data.id=500&type=payment`, { method: 'POST' }))).toBe(401);
    expect(await db.paymentEvent.count()).toBe(0);
  });
  it('records once when the same delivery is repeated 10 times at once', async () => {
    expect(await Promise.all(Array.from({ length: 10 }, () => receive(request())))).toEqual(Array(10).fill(200));
    expect(await db.paymentEvent.count()).toBe(1);
  });
  it('acknowledges but ignores other event types and strange ids', async () => {
    expect(await receive(request('500', 'req-1', { type: 'merchant_order' }))).toBe(200);
    expect(await receive(request('abc'))).toBe(200);
    expect(await db.paymentEvent.count()).toBe(0);
  });
  it('confirms through the whole path, once, with 10 different deliveries', async () => {
    const { id } = await paid();
    for (let i = 0; i < 10; i++) await receive(request('500', `req-${i}`));
    await Promise.all([processEvents(db, gateway, NOW), processEvents(db, gateway, NOW)]);
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await outbox('email.confirmation')).toHaveLength(1);
    expect(await db.paymentEvent.count({ where: { processedAt: null } })).toBe(0);
  });
  it('keeps a failed event for the next run without blocking the others', async () => {
    await receive(request('404', 'req-a'));
    const { id } = await paid();
    await receive(request('500', 'req-b'));
    await processEvents(db, gateway, NOW);
    expect(await statusOf(id)).toBe('CONFIRMED');
    expect(await db.paymentEvent.findMany({ where: { processedAt: null } })).toMatchObject([{ providerId: '404', attempts: 1 }]);
  });
  it('never trusts what the notification says about the payment', async () => {
    const { id } = await paid({ status: 'pending' });
    const forged = new Request(request().url, { method: 'POST', headers: request().headers, body: '{"status":"approved"}' });
    await receive(forged);
    await processEvents(db, gateway, NOW);
    expect(await statusOf(id)).toBe('RESERVED');
  });
});
