import { z } from 'zod';
import type { Outbox, PrismaClient } from '@/generated/prisma/client';
import type { PaymentGateway } from '@/integrations/payments/types';

const payloadSchema = z.object({ paymentId: z.string(), providerId: z.string() });

/** Consulta antes de devolver: a resposta anterior pode ter se perdido, ou o provedor já ter estornado. */
export async function executeRefund(db: PrismaClient, gateway: PaymentGateway, item: Outbox, now: Date): Promise<void> {
  const { paymentId, providerId } = payloadSchema.parse(item.payload);
  const found = await gateway.getPayment(providerId);
  if (!found) throw new Error('Pagamento não encontrado no provedor');
  if (found.reference !== paymentId) throw new Error('Pagamento de outra reserva');
  if (found.status !== 'refunded') await gateway.refund(providerId, item.dedupeKey);

  await db.payment.updateMany({ where: { id: paymentId, providerId }, data: { status: 'REFUNDED' } });
  // Devolvido: nada mais a fazer sobre a falha anterior nem sobre o valor divergente.
  const resolved = [alertKey(providerId), `payment.mismatch:${providerId}`];
  await db.alert.updateMany({ where: { dedupeKey: { in: resolved }, resolvedAt: null }, data: { resolvedAt: now } });
}

export async function recordRefundFailure(db: PrismaClient, item: Outbox): Promise<void> {
  const payload = payloadSchema.safeParse(item.payload);
  if (!payload.success) return;
  const { paymentId, providerId } = payload.data;
  await db.payment.updateMany({
    where: { id: paymentId, providerId, status: 'REFUND_PENDING' },
    data: { status: 'REFUND_FAILED' },
  });
  await db.alert.createMany({
    data: [{ dedupeKey: alertKey(providerId), kind: 'refund.failed', details: { paymentId, providerId } }],
    skipDuplicates: true,
  });
}

const alertKey = (providerId: string) => `refund.failed:${providerId}`;
