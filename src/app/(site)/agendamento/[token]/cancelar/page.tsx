import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db';
import { customerRights } from '@/domain/booking';
import { longDate, money, time } from '@/format';
import { findByToken } from '@/services/manageToken';
import { cancelAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Cancel({ params, searchParams }: PageProps<'/agendamento/[token]/cancelar'>) {
  const { token } = await params;
  const booking = await findByToken(getDb(), token, new Date());
  if (!booking) notFound();
  const now = new Date();
  if (booking.status !== 'CONFIRMED' || booking.startsAt <= now) redirect(`/agendamento/${token}`);

  const refund = customerRights(booking, now).refund;
  return (
    <>
      <h1 className="text-3xl">Cancelar agendamento?</h1>
      <div role="alert">
        {(await searchParams).aviso === 'mudou' && (
          <p className="bg-danger-soft border-danger mt-4 border-l-4 p-4">
            O prazo de reembolso mudou enquanto você decidia. Nada foi cancelado: confira e confirme de novo.
          </p>
        )}
      </div>
      <p className="mt-4">
        {booking.service.name} com {booking.professional.name}, {longDate(booking.startsAt)}, às {time(booking.startsAt)}.
      </p>
      {refund ? (
        <p className="bg-accent-soft border-accent mt-4 border-l-4 p-4">
          Você receberá de volta o valor integral de {money(booking.priceCents)}.
        </p>
      ) : (
        <p className="bg-danger-soft border-danger mt-4 border-l-4 p-4">
          <strong>Você não receberá reembolso.</strong>{' '}
          {booking.lateRescheduledAt
            ? 'Este agendamento já foi remarcado com menos de 24 horas de antecedência.'
            : 'Faltam menos de 24 horas para o horário.'}
        </p>
      )}
      <form action={cancelAction} className="mt-6 flex flex-wrap gap-3">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="expectRefund" value={refund ? 'sim' : 'nao'} />
        <button className="button">{refund ? 'Cancelar e receber reembolso' : 'Cancelar sem reembolso'}</button>
        <Link className="choice min-h-12 px-6" href={`/agendamento/${token}`}>
          Manter agendamento
        </Link>
      </form>
    </>
  );
}
