import { WebhookSignatureValidator } from 'mercadopago';

const TOLERANCE_MS = 10 * 60_000;

type Input = { signature: string | null; requestId: string | null; dataId: string | null; secret: string; now: Date };

export function verifySignature({ signature, requestId, dataId, secret, now }: Input): boolean {
  // O SDK aceita assinatura sem estes campos; sem eles, ela não protege o pagamento informado.
  if (!signature || !requestId || !dataId || !secret) return false;
  try {
    WebhookSignatureValidator.validate({ xSignature: signature, xRequestId: requestId, dataId, secret });
  } catch {
    return false;
  }
  // Conferimos o prazo aqui porque o SDK supõe segundos, e milissegundos seriam recusados.
  const ts = Number(/(?:^|,)\s*ts=(\d+)/i.exec(signature)?.[1]);
  const sentAt = ts > 1e12 ? ts : ts * 1000;
  return Math.abs(now.getTime() - sentAt) <= TOLERANCE_MS;
}
