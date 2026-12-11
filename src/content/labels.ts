import type { BookingStatus, PaymentStatus } from '@/generated/prisma/enums';

export const BOOKING_LABEL: Record<BookingStatus, string> = {
  RESERVED: 'Aguardando pagamento',
  CONFIRMED: 'Confirmado',
  EXPIRED: 'Não confirmado',
  CANCELED: 'Cancelado',
  COMPLETED: 'Concluído',
  NO_SHOW: 'Não compareceu',
};

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  PENDING: 'Aguardando',
  APPROVED: 'Pago',
  REJECTED: 'Recusado',
  REFUND_PENDING: 'Reembolso em andamento',
  REFUND_FAILED: 'Reembolso com falha',
  REFUNDED: 'Reembolsado',
};

export const ALERT_LABEL: Record<string, string> = {
  'payment.mismatch': 'Pagamento com valor ou moeda diferente do agendamento. Não foi confirmado e está sendo devolvido automaticamente.',
  'payment.unknown': 'Pagamento sem agendamento correspondente. Confira no Mercado Pago.',
  'payment.returned': 'Pagamento devolvido fora do sistema, mas o agendamento segue confirmado.',
  'payment.event_failed': 'O Mercado Pago avisou sobre um pagamento que o sistema não conseguiu consultar. Confira no Mercado Pago.',
  'refund.failed': 'Reembolso com falha. O sistema continua tentando: confira o saldo no Mercado Pago.',
  'email.failed': 'Não foi possível enviar um e-mail ao cliente.',
};
