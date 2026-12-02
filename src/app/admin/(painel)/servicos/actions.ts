'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { parseService } from '@/domain/adminForms';
import { parseId } from '@/domain/params';
import { saveCategory, saveService } from '@/services/catalog';
import { requireAdmin } from '../../session';
import type { AdminFormState } from '../AdminForm';

export async function saveServiceAction(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  await requireAdmin();
  const parsed = parseService(form);
  if (!parsed.ok) return parsed;
  const saved = await saveService(getDb(), parseId(form.get('id')), parsed.value);
  if (!saved.ok) return saved;
  redirect('/admin/servicos?aviso=salvo');
}

export async function saveCategoryAction(_state: AdminFormState, form: FormData): Promise<AdminFormState> {
  await requireAdmin();
  const saved = await saveCategory(getDb(), parseId(form.get('id')), String(form.get('name') ?? ''));
  if (!saved.ok) return saved;
  redirect('/admin/servicos?aviso=salvo');
}
