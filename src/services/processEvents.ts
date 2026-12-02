import type { PaymentEvent, PrismaClient } from '@/generated/prisma/client';
import type { PaymentGateway } from '@/integrations/payments/types';
import { settlePayment } from './settlePayment';

const BATCH = 50;
const MAX_ATTEMPTS = 10;
const MINUTE_MS = 60_000;
const MAX_DELAY_MS = 6 * 60 * MINUTE_MS;

/** Os que falharam menos vêm primeiro, para um evento ruim não travar os outros. */
export async function processEvents(db: PrismaClient, gateway: PaymentGateway, now: Date): Promise<void> {
  const events = await db.paymentEvent.findMany({
    where: { processedAt: null, attempts: { lt: MAX_ATTEMPTS }, nextAttempt: { lte: now } },
    orderBy: [{ attempts: 'asc' }, { id: 'asc' }],
    take: BATCH,
  });
  for (const event of events) {
    try {
      await settlePayment(db, gateway, event.providerId, now);
      await db.paymentEvent.update({ where: { id: event.id }, data: { processedAt: now } });
    } catch (error) {
      console.error(`Evento ${event.id} falhou: ${error instanceof Error ? error.name : 'erro desconhecido'}`);
      await postpone(db, event, now);
    }
  }
}

async function postpone(db: PrismaClient, { id, providerId, attempts }: PaymentEvent, now: Date) {
  const delay = Math.min(2 ** attempts * MINUTE_MS, MAX_DELAY_MS);
  const nextAttempt = new Date(now.getTime() + delay);
  const updated = await db.paymentEvent.update({ where: { id }, data: { attempts: { increment: 1 }, nextAttempt } });
  if (updated.attempts < MAX_ATTEMPTS) return;
  await db.alert.createMany({
    data: [{ dedupeKey: `payment.event_failed:${providerId}`, kind: 'payment.event_failed', details: { providerId } }],
    skipDuplicates: true,
  });
}
