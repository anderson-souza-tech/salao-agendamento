'use client';

import { startTransition, useActionState, useEffect, useRef } from 'react';

export type AdminFormState = { errors: string[] };
type Props = {
  action: (state: AdminFormState, form: FormData) => Promise<AdminFormState>;
  submit: string;
  label: string;
  children: React.ReactNode;
};

/** Mantém o que foi digitado quando há erro: o envio é feito aqui, sem o reinício automático do formulário. */
export function AdminForm({ action, submit, label, children }: Props) {
  const [state, dispatch, pending] = useActionState(action, { errors: [] });
  const summary = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (state.errors.length > 0) summary.current?.focus();
  }, [state]);

  return (
    <form
      action={dispatch}
      aria-label={label}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => dispatch(form));
      }}
    >
      {state.errors.length > 0 && (
        <div ref={summary} role="alert" tabIndex={-1} className="bg-danger-soft border-danger mb-4 border-l-4 p-4">
          <ul className="list-disc pl-5">
            {state.errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      )}
      {children}
      <button className="button mt-6" disabled={pending}>
        {pending ? 'Salvando…' : submit}
      </button>
    </form>
  );
}
