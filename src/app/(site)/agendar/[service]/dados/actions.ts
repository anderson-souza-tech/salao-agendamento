'use server';

import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { clientIp } from '../../../../clientIp';
import { paymentUrl } from '../../../paymentUrl';
import { submitReservation, type ReservationErrors } from '@/services/submitReservation';

export type FormState = { errors: ReservationErrors; values: Record<string, string> };

export async function reserveAction(_previous: FormState, form: FormData): Promise<FormState> {
  const result = await submitReservation(getDb(), form, new Date(), await clientIp());
  if (result.ok) redirect(await paymentUrl(result.id));

  const text = (key: string) => {
    const value = form.get(key);
    return typeof value === 'string' ? value.slice(0, 254) : '';
  };
  return {
    errors: result.errors,
    values: { name: text('name'), phone: text('phone'), email: text('email'), policy: text('policy') },
  };
}
