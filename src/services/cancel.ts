import { assertTransition, customerRights } from '@/domain/booking';
import type { PrismaClient } from '@/generated/prisma/client';
import { queueEmail, queueRefund } from './enqueue';
import { lockProfessionals } from './reserve';
import { inTransaction } from './transaction';

export class CancelError extends Error {
  constructor(readonly reason: 'not_allowed' | 'refund_changed') {
    super('Cancelamento não realizado');
    this.name = 'CancelError';
  }
}

type Input =
  | { by: 'salon'; bookingId: string; now: Date }
  /** `expectRefund`: o que a tela mostrou ao cliente. Se mudou, ele precisa confirmar de novo. */
  | { by: 'customer'; bookingId: string; expectRefund: boolean; now: Date };

export function cancelBooking(db: PrismaClient, input: Input): Promise<{ refund: boolean }> {
  const { bookingId, now } = input;
  return inTransaction(db, async (tx) => {
    const target = await tx.booking.findUnique({ where: { id: bookingId }, select: { professionalId: true } });
    if (!target) throw new CancelError('not_allowed');
    await lockProfessionals(tx, [target.professionalId]);

    const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { payment: true } });
    if (booking.status !== 'CONFIRMED') throw new CancelError('not_allowed');
    const refund = input.by === 'salon' || customerRights(booking, now).refund;
    if (input.by === 'customer') {
      if (booking.startsAt <= now) throw new CancelError('not_allowed');
      if (input.expectRefund !== refund) throw new CancelError('refund_changed');
    }

    assertTransition(booking.status, 'CANCELED');
    await tx.booking.update({ where: { id: bookingId }, data: { status: 'CANCELED' } });
    await tx.bookingBlock.deleteMany({ where: { bookingId } });
    if (refund && booking.payment?.status === 'APPROVED' && booking.payment.providerId) {
      await tx.payment.update({ where: { id: booking.payment.id }, data: { status: 'REFUND_PENDING' } });
      await queueRefund(tx, booking.payment.id, booking.payment.providerId);
    }
    await queueEmail(tx, 'email.canceled', bookingId);
    return { refund };
  });
}
