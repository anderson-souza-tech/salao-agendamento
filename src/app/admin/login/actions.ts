'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { login } from '@/services/auth';
import { clientIp } from '../../clientIp';
import { writeToken } from '../session';

const text = (value: FormDataEntryValue | null) => (typeof value === 'string' ? value : '');

export async function loginAction(form: FormData) {
  const input = { email: text(form.get('email')), password: text(form.get('password')), ip: await clientIp(), now: new Date() };
  const result = await login(getDb(), input);
  if (!result.ok) redirect(`/admin/login?erro=${result.reason}`);
  await writeToken(result.token);
  redirect('/admin');
}
