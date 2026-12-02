import type { Payment, PrismaClient } from '@/generated/prisma/client';
import type { PaymentGateway } from '@/integrations/payments/types';
import { settlePayment } from '@/services/settlePayment';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const WINDOW_MS = 3 * 24 * HOUR_MS;
const BATCH = 100;

/** Intervalo entre consultas: frequente enquanto o cliente espera, espaçado depois. */
function interval({ status, createdAt }: Payment, now: Date): number {
  if (status === 'APPROVED') return 6 * HOUR_MS; // só para achar um segundo pagamento
  return now.getTime() - createdAt.getTime() < HOUR_MS ? 2 * MINUTE_MS : 30 * MINUTE_MS;
}

/** Recupera pagamentos cuja notificação se perdeu ou foi recusada. */
export async function reconcile(db: PrismaClient, gateway: PaymentGateway, now: Date): Promise<void> {
  const payments = await db.payment.findMany({
    where: {
      status: { in: ['PENDING', 'REJECTED', 'APPROVED'] },
      preferenceId: { not: null },
      createdAt: { gt: new Date(now.getTime() - WINDOW_MS) },
    },
    orderBy: [{ checkedAt: 'asc' }, { createdAt: 'asc' }],
  });
  const due = payments.filter((p) => now.getTime() - (p.checkedAt ?? p.createdAt).getTime() >= interval(p, now));
  for (const { id } of due.slice(0, BATCH)) {
    await db.payment.update({ where: { id }, data: { checkedAt: now } });
    try {
      for (const { providerId } of await gateway.findByReference(id)) await settlePayment(db, gateway, providerId, now);
    } catch (error) {
      console.error(`Reconciliação falhou: ${error instanceof Error ? error.name : 'erro desconhecido'}`);
    }
  }
}
