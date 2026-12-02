export const STATUSES = ['RESERVED', 'CONFIRMED', 'EXPIRED', 'CANCELED', 'COMPLETED', 'NO_SHOW'] as const;
export type Status = (typeof STATUSES)[number];

const NEXT: Record<Status, readonly Status[]> = {
  RESERVED: ['CONFIRMED', 'EXPIRED'],
  EXPIRED: ['CONFIRMED'], // pagamento tardio, com o horário ainda livre
  CONFIRMED: ['COMPLETED', 'NO_SHOW', 'CANCELED'],
  CANCELED: [],
  COMPLETED: [],
  NO_SHOW: [],
};

export function canTransition(from: Status, to: Status): boolean {
  return NEXT[from].includes(to);
}

export function assertTransition(from: Status, to: Status): void {
  if (!canTransition(from, to)) throw new Error(`Transição inválida: ${from} -> ${to}`);
}

const REFUND_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isRefundable(startsAt: Date, now: Date): boolean {
  return startsAt.getTime() - now.getTime() >= REFUND_WINDOW_MS;
}

/** O link de gerenciamento vale até 7 dias depois do fim do horário; remarcar estende o prazo. */
export const MANAGE_LINK_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export function isManageLinkValid(endsAt: Date, now: Date): boolean {
  return now.getTime() - endsAt.getTime() <= MANAGE_LINK_GRACE_MS;
}
