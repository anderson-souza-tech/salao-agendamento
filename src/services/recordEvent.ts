import type { PrismaClient } from '@/generated/prisma/client';
import { verifySignature } from '@/integrations/payments/signature';

/**
 * Só registra que houve novidade em um pagamento. O corpo é ignorado: o estado vem da consulta à API.
 * Devolve o código HTTP da resposta.
 */
export async function receiveWebhook(db: PrismaClient, request: Request, secret: string, now: Date): Promise<200 | 401> {
  const query = new URL(request.url).searchParams;
  const dataId = query.get('data.id');
  const requestId = request.headers.get('x-request-id');
  const isValid = verifySignature({ signature: request.headers.get('x-signature'), requestId, dataId, secret, now });
  if (!isValid) return 401;

  if (query.get('type') !== 'payment' || !/^\d{1,20}$/.test(dataId!)) return 200;
  await db.paymentEvent.createMany({
    data: [{ eventKey: `${dataId}:${requestId!.slice(0, 150)}`, providerId: dataId!, nextAttempt: now }],
    skipDuplicates: true,
  });
  return 200;
}
