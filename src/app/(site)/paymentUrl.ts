import { getDb } from '@/db';
import { parseEnv } from '@/env';
import { getGateway } from '@/integrations/payments';
import { HoldExpiredError, startPayment } from '@/services/startPayment';

/** Endereço de pagamento ou, se não for possível, a página da reserva, que explica e permite tentar de novo. */
export async function paymentUrl(bookingId: string): Promise<string> {
  try {
    return await startPayment(getDb(), getGateway(), { bookingId, appUrl: parseEnv(process.env).APP_URL, now: new Date() });
  } catch (error) {
    if (error instanceof HoldExpiredError) return `/reserva/${bookingId}`;
    console.error(`Pagamento não iniciado: ${error instanceof Error ? error.name : 'erro desconhecido'}`);
    return `/reserva/${bookingId}?falha=pagamento`;
  }
}
