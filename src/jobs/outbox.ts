import { z } from 'zod';
import { buildEmail, isEmailKind, type EmailKind } from '@/content/emails';
import type { Outbox, PrismaClient } from '@/generated/prisma/client';
import type { Mailer } from '@/integrations/email';
import type { PaymentGateway } from '@/integrations/payments/types';
import { issueToken } from '@/services/manageToken';
import { executeRefund, recordRefundFailure } from './refunds';

const MINUTE_MS = 60_000;
const LEASE_MS = 5 * MINUTE_MS;
const MAX_DELAY_MS = 6 * 60 * MINUTE_MS;
const BATCH = 50;
const ALERT_AFTER = 5;
const MAX_EMAIL_ATTEMPTS = 10;

export type OutboxDeps = { mailer: Mailer; gateway: PaymentGateway; appUrl: string };

/** Executa e-mails e reembolsos pendentes. Vários processos podem rodar ao mesmo tempo. */
export async function runOutbox(db: PrismaClient, deps: OutboxDeps, now: Date): Promise<void> {
  const due = await db.outbox.findMany({
    where: {
      doneAt: null,
      nextAttempt: { lte: now },
      OR: [{ kind: 'refund' }, { attempts: { lt: MAX_EMAIL_ATTEMPTS } }],
    },
    orderBy: [{ nextAttempt: 'asc' }, { id: 'asc' }],
    take: BATCH,
  });
  for (const item of due) {
    // Reserva o item por 5 min: quem chegar depois encontra outro número de tentativas e desiste.
    const { count } = await db.outbox.updateMany({
      where: { id: item.id, doneAt: null, attempts: item.attempts },
      data: { attempts: { increment: 1 }, nextAttempt: new Date(now.getTime() + LEASE_MS) },
    });
    if (count === 1) await perform(db, deps, { ...item, attempts: item.attempts + 1 }, now);
  }
}

async function perform(db: PrismaClient, deps: OutboxDeps, item: Outbox, now: Date) {
  try {
    if (item.kind === 'refund') await executeRefund(db, deps.gateway, item, now);
    else if (isEmailKind(item.kind)) await sendEmail(db, deps, item, item.kind);
    else throw new Error('Tipo desconhecido');
    await db.outbox.update({ where: { id: item.id }, data: { doneAt: now, lastError: null } });
  } catch (error) {
    // Só o nome do erro: a mensagem pode trazer dados pessoais.
    const lastError = error instanceof Error ? error.name : 'Unknown';
    const delay = Math.min(2 ** item.attempts * MINUTE_MS, MAX_DELAY_MS);
    await db.outbox.update({ where: { id: item.id }, data: { lastError, nextAttempt: new Date(now.getTime() + delay) } });
    if (item.kind === 'refund') await recordRefundFailure(db, item);
    else if (item.attempts >= ALERT_AFTER) await alertOnce(db, item);
  }
}

async function sendEmail(db: PrismaClient, { mailer, appUrl }: OutboxDeps, item: Outbox, kind: EmailKind) {
  const { bookingId } = z.object({ bookingId: z.string() }).parse(item.payload);
  const booking = await db.booking.findUniqueOrThrow({
    where: { id: bookingId },
    include: { service: true, professional: true, payment: true },
  });
  // Cancelado ou remarcado depois de entrar na fila: o lembrete não vale mais.
  const isStale = booking.status !== 'CONFIRMED' || !item.dedupeKey.endsWith(booking.startsAt.toISOString());
  if (kind === 'email.reminder' && isStale) return;

  const token = await issueToken(db, bookingId);
  const { subject, text } = buildEmail(kind, {
    service: booking.service.name,
    professional: booking.professional.name,
    startsAt: booking.startsAt,
    priceCents: booking.priceCents,
    isRefunding: booking.payment !== null && booking.payment.status.startsWith('REFUND'),
    isLateRescheduled: booking.lateRescheduledAt !== null,
    manageUrl: `${appUrl}/agendamento/${token}`,
  });
  await mailer.send({ to: booking.customerEmail, subject, text });
}

async function alertOnce(db: PrismaClient, item: Outbox) {
  await db.alert.createMany({
    data: [{ dedupeKey: `email.failed:${item.id}`, kind: 'email.failed', details: { outboxId: item.id, kind: item.kind } }],
    skipDuplicates: true,
  });
}
