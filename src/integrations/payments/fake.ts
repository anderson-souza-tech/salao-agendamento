import { isLocalUrl } from '@/env';
import type { CheckoutInput, PaymentGateway, ProviderPayment } from './types';

/** Mercado Pago simulado, em memória. Só funciona em endereço local. */
export class FakeGateway implements PaymentGateway {
  readonly checkouts = new Map<string, CheckoutInput>();
  readonly refunds = new Map<string, string>();
  private readonly payments = new Map<string, ProviderPayment>();
  private nextId = Date.now();

  constructor(private readonly appUrl = 'http://localhost:3000') {
    if (!isLocalUrl(appUrl)) throw new Error('O pagamento simulado só funciona em endereço local');
  }

  async createCheckout(input: CheckoutInput) {
    const preferenceId = `fake-${input.paymentId}`;
    this.checkouts.set(preferenceId, input);
    return { preferenceId, url: `${this.appUrl}/simulador/${preferenceId}` };
  }

  async getPayment(providerId: string) {
    return this.payments.get(providerId) ?? null;
  }

  async findByReference(reference: string) {
    return [...this.payments.values()].filter((p) => p.reference === reference);
  }

  async refund(providerId: string, idempotencyKey: string) {
    const payment = this.payments.get(providerId);
    if (!payment) throw new Error('Pagamento inexistente');
    if (!this.refunds.has(idempotencyKey)) this.refunds.set(idempotencyKey, `refund-${this.refunds.size + 1}`);
    this.payments.set(providerId, { ...payment, status: 'refunded' });
    return { refundId: this.refunds.get(idempotencyKey)! };
  }

  put(payment: ProviderPayment) {
    this.payments.set(payment.providerId, payment);
  }

  newPaymentId() {
    return String(this.nextId++);
  }
}
