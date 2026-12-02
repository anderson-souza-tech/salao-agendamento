'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { runPending } from '@/background';
import { getDb } from '@/db';
import { parseId } from '@/domain/params';
import { markOutcome, OutcomeError, resolveAlert } from '@/services/adminBooking';
import { logout } from '@/services/auth';
import { cancelBooking, CancelError } from '@/services/cancel';
import { clearToken, readToken, requireAdmin } from '../session';

const detail = (id: string, notice: string) => `/admin/agendamento/${encodeURIComponent(id)}?aviso=${notice}`;

export async function logoutAction() {
  await requireAdmin();
  await logout(getDb(), (await readToken())!);
  await clearToken();
  redirect('/admin/login');
}

export async function outcomeAction(form: FormData) {
  await requireAdmin();
  const bookingId = String(form.get('id'));
  const outcome = form.get('outcome') === 'NO_SHOW' ? 'NO_SHOW' : 'COMPLETED';
  let notice = 'marcado';
  try {
    await markOutcome(getDb(), { bookingId, outcome, now: new Date() });
  } catch (error) {
    if (!(error instanceof OutcomeError)) throw error;
    notice = 'recusado';
  }
  redirect(detail(bookingId, notice));
}

export async function cancelBySalonAction(form: FormData) {
  await requireAdmin();
  const bookingId = String(form.get('id'));
  let notice = 'cancelado';
  try {
    await cancelBooking(getDb(), { bookingId, by: 'salon', now: new Date() });
    after(runPending);
  } catch (error) {
    if (!(error instanceof CancelError)) throw error;
    notice = 'recusado';
  }
  redirect(detail(bookingId, notice));
}

export async function resolveAlertAction(form: FormData) {
  await requireAdmin();
  const id = parseId(form.get('id'));
  if (id !== null) await resolveAlert(getDb(), id, new Date());
  redirect('/admin');
}
