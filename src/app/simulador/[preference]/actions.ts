'use server';

import { createHmac, randomUUID } from 'node:crypto';
import { notFound, redirect } from 'next/navigation';
import { parseEnv } from '@/env';
import { getFakeGateway } from '@/integrations/payments';

/** Imita o Mercado Pago: registra o resultado e envia uma notificação assinada de verdade. */
export async function payAction(form: FormData) {
  const gateway = getFakeGateway();
  const checkout = gateway?.checkouts.get(String(form.get('preference')));
  if (!gateway || !checkout) notFound();

  const outcome = form.get('outcome');
  if (outcome === 'silent') redirect(checkout.returnUrl);

  const providerId = gateway.newPaymentId();
  gateway.put({
    providerId,
    reference: checkout.paymentId,
    status: outcome === 'rejected' ? 'rejected' : 'approved',
    amountCents: outcome === 'mismatch' ? 1 : checkout.amountCents,
    currency: 'BRL',
  });

  const requestId = randomUUID();
  const ts = Math.floor(Date.now() / 1000);
  const manifest = `id:${providerId};request-id:${requestId};ts:${ts};`;
  const hash = createHmac('sha256', parseEnv(process.env).MP_WEBHOOK_SECRET).update(manifest).digest('hex');
  await fetch(`${checkout.notificationUrl}?data.id=${providerId}&type=payment`, {
    method: 'POST',
    headers: { 'x-signature': `ts=${ts},v1=${hash}`, 'x-request-id': requestId },
  });
  redirect(checkout.returnUrl);
}
