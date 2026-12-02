'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef } from 'react';
import { reserveAction, type FormState } from './actions';

type Props = { serviceId: number; professional: string; startsAt: string; backHref: string };

const FIELDS = [
  { name: 'name', label: 'Nome completo', type: 'text', autoComplete: 'name', inputMode: 'text' },
  { name: 'phone', label: 'Celular com DDD', type: 'tel', autoComplete: 'tel-national', inputMode: 'tel' },
  { name: 'email', label: 'E-mail', type: 'email', autoComplete: 'email', inputMode: 'email' },
] as const;

const INITIAL: FormState = { errors: {}, values: {} };

export function CustomerForm({ serviceId, professional, startsAt, backHref }: Props) {
  const [{ errors, values }, action, pending] = useActionState(reserveAction, INITIAL);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      form.current?.querySelector<HTMLElement>('[data-slot-error], [aria-invalid="true"]')?.focus();
    }
  }, [errors]);

  return (
    <form ref={form} action={action} noValidate className="mt-8" aria-labelledby="titulo-dados">
      <h2 id="titulo-dados" className="text-xl">
        Seus dados
      </h2>
      {errors.slot && (
        <div role="alert" tabIndex={-1} data-slot-error className="bg-danger-soft border-danger mt-3 border-l-4 p-4">
          <p>{errors.slot}</p>
          <Link href={backHref} className="text-accent underline underline-offset-4">
            Ver horários livres
          </Link>
        </div>
      )}
      <input type="hidden" name="serviceId" value={serviceId} />
      <input type="hidden" name="professional" value={professional} />
      <input type="hidden" name="startsAt" value={startsAt} />

      {FIELDS.map(({ name, label, ...input }) => (
        <div key={name} className="mt-4">
          <label htmlFor={name} className="font-semibold">
            {label}
          </label>
          <input
            {...input}
            id={name}
            name={name}
            required
            defaultValue={values[name]}
            className="field"
            aria-invalid={errors[name] ? true : undefined}
            aria-describedby={errors[name] ? `${name}-erro` : undefined}
          />
          <FieldError id={`${name}-erro`} message={errors[name]} />
        </div>
      ))}

      <div className="mt-6">
        <label htmlFor="policy" className="flex min-h-11 items-center gap-3">
          <input
            id="policy"
            name="policy"
            type="checkbox"
            required
            key={values.policy}
            defaultChecked={values.policy === 'on'}
            className="accent-accent size-6 shrink-0"
            aria-invalid={errors.policy ? true : undefined}
            aria-describedby={errors.policy ? 'policy-erro' : undefined}
          />
          Li e aceito a política de cancelamento
        </label>
        <FieldError id="policy-erro" message={errors.policy} />
      </div>

      <button type="submit" className="button mt-6 w-full sm:w-auto" disabled={pending}>
        {pending ? 'Reservando…' : 'Reservar e pagar'}
      </button>
      <p className="text-muted mt-3 text-sm">O horário fica reservado por 30 minutos. O pagamento é feito no Mercado Pago, por Pix ou cartão.</p>
    </form>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-danger mt-1">
      {message}
    </p>
  ) : null;
}
