import { DateTime } from 'luxon';
import { z } from 'zod';
import { ZONE } from '@/domain/availability';
import type { CheckoutInput, PaymentGateway, ProviderPayment } from './types';

const API = 'https://api.mercadopago.com';
const TIMEOUT_MS = 10_000;

// O endereço vai direto para o navegador do cliente: só HTTPS e domínio do Mercado Pago.
const checkoutUrl = z.url({ protocol: /^https$/, hostname: /^([a-z0-9-]+\.)*mercadopago\.com(\.br)?$/ });
const preferenceSchema = z.object({ id: z.string(), init_point: checkoutUrl });
const refundSchema = z.object({ id: z.coerce.string() });
const paymentSchema = z.object({
  id: z.coerce.string(),
  status: z.string(),
  external_reference: z.string().nullish(),
  transaction_amount: z.number(),
  transaction_amount_refunded: z.number().nullish(),
  currency_id: z.string(),
});

const searchSchema = z.object({ results: z.array(paymentSchema) });

const STATUS: Record<string, ProviderPayment['status']> = {
  approved: 'approved',
  refunded: 'refunded',
  charged_back: 'refunded',
  rejected: 'rejected',
  cancelled: 'rejected',
};

export class MercadoPagoGateway implements PaymentGateway {
  constructor(
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async createCheckout(input: CheckoutInput) {
    const isPublic = input.returnUrl.startsWith('https://');
    const response = await this.call('POST', '/checkout/preferences', input.paymentId, {
      items: [{ id: input.paymentId, title: input.title, quantity: 1, currency_id: 'BRL', unit_price: input.amountCents / 100 }],
      external_reference: input.paymentId,
      binary_mode: true,
      date_of_expiration: DateTime.fromJSDate(input.expiresAt, { zone: ZONE }).toISO(),
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }], installments: 1 },
      back_urls: { success: input.returnUrl, pending: input.returnUrl, failure: input.returnUrl },
      ...(isPublic ? { auto_return: 'approved', notification_url: input.notificationUrl } : {}),
    });
    const { id, init_point } = preferenceSchema.parse(await this.read(response));
    return { preferenceId: id, url: init_point };
  }

  async getPayment(providerId: string): Promise<ProviderPayment | null> {
    const response = await this.call('GET', `/v1/payments/${numericId(providerId)}`);
    if (response.status === 404) return null;
    return toPayment(paymentSchema.parse(await this.read(response)));
  }

  async findByReference(reference: string): Promise<ProviderPayment[]> {
    const query = new URLSearchParams({ external_reference: reference, limit: '50' });
    const { results } = searchSchema.parse(await this.read(await this.call('GET', `/v1/payments/search?${query}`)));
    return results.map(toPayment);
  }

  async refund(providerId: string, idempotencyKey: string) {
    const response = await this.call('POST', `/v1/payments/${numericId(providerId)}/refunds`, idempotencyKey, {});
    return { refundId: refundSchema.parse(await this.read(response)).id };
  }

  private call(method: string, path: string, idempotencyKey?: string, body?: unknown) {
    return this.fetcher(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  /** A mensagem não inclui a resposta: ela pode conter dados pessoais. */
  private async read(response: Response): Promise<unknown> {
    if (!response.ok) throw new Error(`Mercado Pago respondeu HTTP ${response.status}`);
    return response.json();
  }
}

function toPayment(payment: z.infer<typeof paymentSchema>): ProviderPayment {
  return {
    providerId: payment.id,
    reference: payment.external_reference ?? '',
    status: payment.transaction_amount_refunded ? 'refunded' : (STATUS[payment.status] ?? 'pending'),
    amountCents: Math.round(payment.transaction_amount * 100),
    currency: payment.currency_id,
  };
}

function numericId(id: string): string {
  if (!/^\d{1,20}$/.test(id)) throw new Error('Identificador de pagamento inválido');
  return id;
}
