'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { parseTimeOff } from '@/domain/adminForms';
import { parseId } from '@/domain/params';
import { longDate, time } from '@/format';
import { createTimeOff, removeTimeOff } from '@/services/block';
import { requireAdmin } from '../../session';
import type { AdminFormState } from '../AdminForm';

export async function createTimeOffAction(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  await requireAdmin();
  const now = new Date();
  const parsed = parseTimeOff(form, now);
  if (!parsed.ok) return parsed;
  const result = await createTimeOff(getDb(), parsed.value, now);
  if (!result.ok) {
    const list = result.conflicts.map((c) => `${longDate(c.startsAt)}, às ${time(c.startsAt)}: ${c.customerName}`);
    return { errors: ['Não foi possível bloquear. Resolva antes os agendamentos deste período:', ...list] };
  }
  redirect('/admin/bloqueios?aviso=salvo');
}

export async function removeTimeOffAction(form: FormData) {
  await requireAdmin();
  const id = parseId(form.get('id'));
  if (id !== null) await removeTimeOff(getDb(), id);
  redirect('/admin/bloqueios?aviso=removido');
}
