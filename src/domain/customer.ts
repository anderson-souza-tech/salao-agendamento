import { z } from 'zod';

export type Customer = { name: string; phone: string; email: string };
export type CustomerErrors = Partial<Record<'name' | 'phone' | 'email' | 'policy', string>>;

const NAME = 'Informe seu nome (de 2 a 100 letras).';
const PHONE = 'Informe um celular com DDD, como (11) 99999-0000.';
const EMAIL = 'Informe um e-mail válido, como nome@exemplo.com.';
const POLICY = 'Para continuar, aceite a política de cancelamento.';

const schema = z.object({
  name: z
    .string(NAME)
    .refine((v) => !/\p{Cc}/u.test(v), NAME)
    .transform((v) => v.trim().replace(/\s+/g, ' '))
    .refine((v) => v.length >= 2 && v.length <= 100, NAME),
  phone: z
    .string(PHONE)
    .transform((v) => v.replace(/\D/g, '').replace(/^55(?=\d{11}$)/, ''))
    .refine((v) => /^[1-9][1-9]9\d{8}$/.test(v), PHONE),
  email: z.string(EMAIL).trim().toLowerCase().max(254, EMAIL).pipe(z.email(EMAIL)),
  policy: z.literal('on', POLICY),
});

export function parseCustomer(input: Record<string, unknown>): { ok: true; customer: Customer } | { ok: false; errors: CustomerErrors } {
  const result = schema.safeParse(input);
  if (result.success) {
    const { name, phone, email } = result.data;
    return { ok: true, customer: { name, phone, email } };
  }
  const errors: CustomerErrors = {};
  for (const issue of result.error.issues) {
    errors[issue.path[0] as keyof CustomerErrors] ??= issue.message;
  }
  return { ok: false, errors };
}
