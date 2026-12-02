export type CheckoutInput = {
  /** Nosso id: vira a referência externa e a chave de idempotência. */
  paymentId: string;
  title: string;
  amountCents: number;
  expiresAt: Date;
  returnUrl: string;
  notificationUrl: string;
};

export type ProviderPayment = {
  providerId: string;
  reference: string;
  status: 'pending' | 'approved' | 'rejected' | 'refunded';
  amountCents: number;
  currency: string;
};

export interface PaymentGateway {
  createCheckout(input: CheckoutInput): Promise<{ preferenceId: string; url: string }>;
  /** null apenas quando o provedor afirma que não existe; falha de rede lança erro. */
  getPayment(providerId: string): Promise<ProviderPayment | null>;
  /** Todos os pagamentos feitos para uma referência nossa. */
  findByReference(reference: string): Promise<ProviderPayment[]>;
  refund(providerId: string, idempotencyKey: string): Promise<{ refundId: string }>;
}
