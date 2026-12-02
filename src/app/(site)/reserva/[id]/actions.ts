'use server';

import { redirect } from 'next/navigation';
import { paymentUrl } from '../../paymentUrl';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export async function payBooking(form: FormData) {
  const id = String(form.get('id'));
  redirect(UUID.test(id) ? await paymentUrl(id) : '/');
}
