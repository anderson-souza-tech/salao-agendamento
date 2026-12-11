import { blocksFor } from '@/domain/availability';
import { assertTransition } from '@/domain/booking';
import type { Booking, Payment, Prisma, PrismaClient } from '@/generated/prisma/client';
import type { PaymentGateway, ProviderPayment } from '@/integrations/payments/types';
import { queueEmail, queueRefund } from './enqueue';
import { lockProfessionals, releaseExpiredHolds } from './reserve';
import { inTransaction } from './transaction';

type Tx = Prisma.TransactionClient;

/** Aplica o estado real do pagamento, consultado no provedor. Pode repetir à vontade. */
export async function settlePayment(db: PrismaClient, gateway: PaymentGateway, providerId: string, now: Date): Promise<void> {
  const found = await gateway.getPayment(providerId);
  if (!found) throw new Error('Pagamento não encontrado no provedor');

  const target = await db.payment.findUnique({ where: { id: found.reference }, include: { booking: true } });
  if (!target) return addAlert(db, 'payment.unknown', found);

  await inTransaction(db, async (tx) => {
    await lockProfessionals(tx, [target.booking.professionalId]);
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: target.id }, include: { booking: true } });
    switch (found.status) {
      case 'approved':
        return applyApproved(tx, payment, found, now);
      case 'refunded':
        return applyRefunded(tx, payment, found);
      case 'rejected':
        // Uma tentativa recusada não desfaz outra aprovada: só muda o que ainda está pendente.
        await tx.payment.updateMany({ where: { id: payment.id, status: 'PENDING' }, data: { status: 'REJECTED' } });
    }
  });
}

async function applyApproved(tx: Tx, payment: Payment & { booking: Booking }, found: ProviderPayment, now: Date) {
  if (isDivergent(payment, found)) {
    // Não confirma e devolve tudo. O pagamento nosso segue pendente: o cliente ainda pode pagar o valor certo.
    await addAlert(tx, 'payment.mismatch', found);
    return queueRefund(tx, payment.id, found.providerId);
  }
  const isOpen = payment.status === 'PENDING' || payment.status === 'REJECTED';
  if (!isOpen) {
    // Mesmo pagamento outra vez: nada a fazer. Outro pagamento: cliente pagou duas vezes.
    if (payment.providerId !== found.providerId) await queueRefund(tx, payment.id, found.providerId);
    return;
  }

  if (await claimSlot(tx, payment.booking, now)) {
    await setStatus(tx, payment.booking, 'CONFIRMED');
    await tx.payment.update({ where: { id: payment.id }, data: { status: 'APPROVED', providerId: found.providerId } });
    await queueEmail(tx, 'email.confirmation', payment.bookingId);
    return;
  }

  if (payment.booking.status === 'RESERVED') await expire(tx, payment.booking);
  await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUND_PENDING', providerId: found.providerId } });
  await queueRefund(tx, payment.id, found.providerId);
  await queueEmail(tx, 'email.late_refund', payment.bookingId);
}

async function applyRefunded(tx: Tx, payment: Payment & { booking: Booking }, found: ProviderPayment) {
  // Devolução de um segundo pagamento não muda o pagamento que vale.
  if (payment.providerId !== null && payment.providerId !== found.providerId) return;
  // Devolução de um pagamento com valor divergente: ele nunca valeu por este pagamento.
  if (payment.providerId === null && isDivergent(payment, found)) return;
  if (payment.status === 'REFUNDED') return;
  if (payment.status === 'APPROVED' && payment.booking.status === 'CONFIRMED') await addAlert(tx, 'payment.returned', found);
  await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED', providerId: found.providerId } });
}

function isDivergent(payment: Payment, found: ProviderPayment): boolean {
  return found.amountCents !== payment.amountCents || found.currency !== 'BRL';
}

/** Garante os blocos do horário para este agendamento. Exige o profissional travado. */
async function claimSlot(tx: Tx, booking: Booking, now: Date): Promise<boolean> {
  if (booking.status !== 'RESERVED' && booking.status !== 'EXPIRED') return false;
  if (booking.status === 'RESERVED' && booking.holdExpiresAt > now) return true;

  // Pagamento tardio: a reserva já não protege o horário, então é preciso conferir tudo de novo.
  const { id, professionalId, startsAt, endsAt } = booking;
  if (startsAt <= now) return false;
  const overlap = { professionalId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } };
  if (await tx.timeOff.count({ where: overlap })) return false;
  await releaseExpiredHolds(tx, professionalId, startsAt, endsAt, now, id);

  const blocks = await tx.bookingBlock.findMany({ where: { professionalId, startsAt: { gte: startsAt, lt: endsAt } } });
  if (blocks.some((block) => block.bookingId !== id)) return false;
  if (blocks.length === 0) {
    const minutes = (endsAt.getTime() - startsAt.getTime()) / 60_000;
    await tx.bookingBlock.createMany({
      data: blocksFor(startsAt, minutes).map((block) => ({ professionalId, startsAt: block, bookingId: id })),
    });
  }
  return true;
}

async function setStatus(tx: Tx, booking: Booking, to: 'CONFIRMED' | 'EXPIRED') {
  assertTransition(booking.status, to);
  await tx.booking.update({ where: { id: booking.id }, data: { status: to } });
}

async function expire(tx: Tx, booking: Booking) {
  await setStatus(tx, booking, 'EXPIRED');
  await tx.bookingBlock.deleteMany({ where: { bookingId: booking.id } });
}

async function addAlert(client: Tx | PrismaClient, kind: string, found: ProviderPayment) {
  const dedupeKey = `${kind}:${found.providerId}`;
  await client.alert.createMany({ data: [{ dedupeKey, kind, details: { ...found } }], skipDuplicates: true });
}
