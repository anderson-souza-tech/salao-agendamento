'use server';

import { notFound, redirect } from 'next/navigation';
import { after } from 'next/server';
import { runPending } from '@/background';
import { getDb } from '@/db';
import { parseInstant } from '@/domain/params';
import { cancelBooking, CancelError } from '@/services/cancel';
import { findByToken } from '@/services/manageToken';
import { reschedule, RescheduleError } from '@/services/reschedule';
import { SlotUnavailableError } from '@/services/reserve';

/** Cada ação confere o token de novo: ela pode ser chamada sem passar pela página. */
async function authorize(form: FormData) {
  const token = String(form.get('token'));
  const booking = await findByToken(getDb(), token, new Date());
  if (!booking) notFound();
  return { base: `/agendamento/${token}`, bookingId: booking.id };
}

export async function cancelAction(form: FormData) {
  const { base, bookingId } = await authorize(form);
  let next = `${base}?aviso=cancelado`;
  try {
    const expectRefund = form.get('expectRefund') === 'sim';
    await cancelBooking(getDb(), { bookingId, by: 'customer', expectRefund, now: new Date() });
    after(runPending);
  } catch (error) {
    if (!(error instanceof CancelError)) throw error;
    next = error.reason === 'refund_changed' ? `${base}/cancelar?aviso=mudou` : base;
  }
  redirect(next);
}

export async function rescheduleAction(form: FormData) {
  const { base, bookingId } = await authorize(form);
  const startsAt = parseInstant(form.get('startsAt'));
  let next = `${base}?aviso=remarcado`;
  try {
    if (!startsAt) throw new SlotUnavailableError();
    const expectLate = form.get('expectLate') === 'sim';
    await reschedule(getDb(), { bookingId, startsAt, now: new Date(), expectLate });
    after(runPending);
  } catch (error) {
    if (error instanceof SlotUnavailableError) next = `${base}/remarcar?aviso=indisponivel`;
    else if (error instanceof RescheduleError) next = error.reason === 'late_changed' ? `${base}/remarcar?aviso=mudou` : base;
    else throw error;
  }
  redirect(next);
}
