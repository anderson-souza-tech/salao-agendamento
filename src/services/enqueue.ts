import type { EmailKind } from '@/content/emails';
import type { Prisma, PrismaClient } from '@/generated/prisma/client';

type Tx = Prisma.TransactionClient | PrismaClient;

/** Na mesma transação da mudança de estado. A chave impede repetir o efeito. */
function enqueue(tx: Tx, dedupeKey: string, kind: string, payload: Prisma.InputJsonObject) {
  // Vencido desde sempre: pronto para executar, sem depender do relógio do banco.
  const item = { dedupeKey, kind, payload, nextAttempt: new Date(0) };
  return tx.outbox.createMany({ data: [item], skipDuplicates: true });
}

/** `occasion` distingue avisos que podem se repetir, como remarcações. */
export function queueEmail(tx: Tx, kind: EmailKind, bookingId: string, occasion = '') {
  return enqueue(tx, `${kind}:${bookingId}:${occasion}`, kind, { bookingId });
}

export function queueRefund(tx: Tx, paymentId: string, providerId: string) {
  return enqueue(tx, `refund:${providerId}`, 'refund', { paymentId, providerId });
}
