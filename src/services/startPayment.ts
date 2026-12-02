import type { PrismaClient } from '@/generated/prisma/client';
import type { PaymentGateway } from '@/integrations/payments/types';
import { inTransaction } from './transaction';

export class HoldExpiredError extends Error {
  constructor() {
    super('A reserva não está mais ativa');
    this.name = 'HoldExpiredError';
  }
}

type Input = { bookingId: string; appUrl: string; now: Date };

/** Devolve o endereço de pagamento, sempre o mesmo para a mesma reserva. */
export function startPayment(db: PrismaClient, gateway: PaymentGateway, { bookingId, appUrl, now }: Input): Promise<string> {
  return inTransaction(db, async (tx) => {
    // A trava fica durante a chamada externa (limite de 10 s) para que um clique duplo não crie duas cobranças.
    await tx.$queryRaw`SELECT id FROM Booking WHERE id = ${bookingId} FOR UPDATE`;
    const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: { service: true, payment: true } });
    if (!booking || booking.status !== 'RESERVED' || booking.holdExpiresAt <= now) throw new HoldExpiredError();
    if (booking.payment?.checkoutUrl) return booking.payment.checkoutUrl;

    const payment = booking.payment ?? (await tx.payment.create({ data: { bookingId, amountCents: booking.priceCents } }));
    const { preferenceId, url } = await gateway.createCheckout({
      paymentId: payment.id,
      title: booking.service.name,
      amountCents: payment.amountCents,
      expiresAt: booking.holdExpiresAt,
      returnUrl: `${appUrl}/reserva/${bookingId}`,
      notificationUrl: `${appUrl}/api/webhooks/mercadopago`,
    });
    await tx.payment.update({ where: { id: payment.id }, data: { preferenceId, checkoutUrl: url } });
    return url;
  });
}
