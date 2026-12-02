'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { parseName, parseShifts } from '@/domain/adminForms';
import { parseId } from '@/domain/params';
import { saveProfessional } from '@/services/staff';
import { requireAdmin } from '../../session';
import type { AdminFormState } from '../AdminForm';

export async function saveProfessionalAction(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  await requireAdmin();
  const name = parseName(form);
  const shifts = parseShifts(form);
  const errors = [...(name === null ? ['Informe o nome, com até 100 letras.'] : []), ...(shifts.ok ? [] : shifts.errors)];
  if (name === null || !shifts.ok) return { errors };

  const serviceIds = [...new Set(form.getAll('services').map(parseId))].filter((id) => id !== null);
  const data = { name, active: form.get('active') === 'on', serviceIds, shifts: shifts.value };
  const saved = await saveProfessional(getDb(), parseId(form.get('id')), data);
  if (!saved.ok) return saved;
  redirect('/admin/profissionais?aviso=salvo');
}
