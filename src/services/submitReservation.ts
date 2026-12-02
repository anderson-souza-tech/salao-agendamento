import { POLICY } from '@/content/policy';
import { parseCustomer, type CustomerErrors } from '@/domain/customer';
import { parseInstant, parseProfessional, parseId } from '@/domain/params';
import type { PrismaClient } from '@/generated/prisma/client';
import { allow } from './rateLimit';
import { reserve, SlotUnavailableError } from './reserve';

export type ReservationErrors = CustomerErrors & { slot?: string };
export type ReservationResult = { ok: true; id: string } | { ok: false; errors: ReservationErrors };

const MAX_PER_EMAIL = 5;
const MAX_PER_IP = 20;
const TOO_MANY = 'Muitas tentativas em pouco tempo. Aguarde até uma hora e tente de novo.';
const SLOT_GONE = 'Este horário não está mais disponível. Escolha outro para continuar.';

/** Preço, duração e versão da política vêm sempre do servidor, nunca do formulário. */
export async function submitReservation(db: PrismaClient, form: FormData, now: Date, ip: string): Promise<ReservationResult> {
  const serviceId = parseId(form.get('serviceId'));
  const professionalId = parseProfessional(form.get('professional'));
  const startsAt = parseInstant(form.get('startsAt'));
  if (serviceId === null || professionalId === undefined || startsAt === null) {
    return { ok: false, errors: { slot: SLOT_GONE } };
  }

  const parsed = parseCustomer(Object.fromEntries(form));
  if (!parsed.ok) return parsed;

  // Cada reserva segura um horário por 30 min: sem limite, alguém poderia esvaziar a agenda sem pagar.
  const allowed =
    (await allow(db, `reserve:email:${parsed.customer.email}`, MAX_PER_EMAIL, now)) &&
    (await allow(db, `reserve:ip:${ip}`, MAX_PER_IP, now));
  if (!allowed) return { ok: false, errors: { slot: TOO_MANY } };

  try {
    const booking = await reserve(db, {
      serviceId,
      professionalId,
      startsAt,
      customer: parsed.customer,
      policyVersion: POLICY.version,
      now,
    });
    return { ok: true, id: booking.id };
  } catch (error) {
    if (error instanceof SlotUnavailableError) return { ok: false, errors: { slot: SLOT_GONE } };
    throw error;
  }
}
