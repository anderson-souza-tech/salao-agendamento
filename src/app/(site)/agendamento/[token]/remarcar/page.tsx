import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db';
import { customerRights } from '@/domain/booking';
import { clampDate, parseInstant } from '@/domain/params';
import { longDate, time } from '@/format';
import { findByToken } from '@/services/manageToken';
import { getRescheduleWeek } from '@/services/reschedule';
import { WeekPicker } from '../../../WeekPicker';
import { rescheduleAction } from '../actions';

export const dynamic = 'force-dynamic';

const LATE_WARNING = (
  <p className="bg-danger-soft border-danger mt-4 border-l-4 p-4">
    <strong>Faltam menos de 24 horas.</strong> Você pode remarcar uma única vez, sem reembolso: depois disso, o novo
    horário não poderá ser remarcado de novo nem cancelado com reembolso.
  </p>
);

export default async function Reschedule({ params, searchParams }: PageProps<'/agendamento/[token]/remarcar'>) {
  const { token } = await params;
  const query = await searchParams;
  const db = getDb();
  const booking = await findByToken(db, token, new Date());
  if (!booking) notFound();
  const now = new Date();
  const base = `/agendamento/${token}`;
  const rights = customerRights(booking, now);
  if (booking.status !== 'CONFIRMED' || !rights.reschedule) redirect(base);

  const chosen = parseInstant(query.inicio);
  const current = `${longDate(booking.startsAt)}, às ${time(booking.startsAt)}`;
  const back = (
    <Link href={base} className="text-accent underline underline-offset-4">
      Voltar sem remarcar
    </Link>
  );

  if (chosen) {
    return (
      <>
        {back}
        <h1 className="mt-4 text-3xl">Confirmar novo horário?</h1>
        <p className="mt-4">
          {booking.service.name} com {booking.professional.name}.
        </p>
        <p className="text-muted mt-2">De {current}</p>
        <p className="mt-1 font-semibold">
          Para {longDate(chosen)}, às {time(chosen)}
        </p>
        {rights.lateReschedule && LATE_WARNING}
        <form action={rescheduleAction} className="mt-6 flex flex-wrap gap-3">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="startsAt" value={chosen.toISOString()} />
          <input type="hidden" name="expectLate" value={rights.lateReschedule ? 'sim' : 'nao'} />
          <button className="button">Confirmar remarcação</button>
          <Link className="choice min-h-12 px-6" href={`${base}/remarcar`}>
            Escolher outro horário
          </Link>
        </form>
      </>
    );
  }

  const from = clampDate(query.semana, now);
  const week = await getRescheduleWeek(db, booking.id, from, now);
  const href = (over: Record<string, string>) => `${base}/remarcar?${new URLSearchParams({ semana: from, ...over })}`;
  return (
    <>
      {back}
      <h1 className="mt-4 text-3xl">Remarcar</h1>
      <div role="alert">
        {query.aviso === 'indisponivel' && (
          <p className="bg-danger-soft border-danger mt-4 border-l-4 p-4">
            Este horário não está mais disponível. Seu horário atual foi mantido: escolha outro.
          </p>
        )}
        {query.aviso === 'mudou' && (
          <p className="bg-danger-soft border-danger mt-4 border-l-4 p-4">
            O prazo de 24 horas mudou enquanto você decidia. Nada foi remarcado: confira as condições e escolha de novo.
          </p>
        )}
      </div>
      <p className="mt-2">
        {booking.service.name} com {booking.professional.name}. Horário atual: {current}.
      </p>
      {rights.lateReschedule && LATE_WARNING}
      <WeekPicker
        week={week}
        from={from}
        day={query.dia}
        now={now}
        emptyHint="Veja outros dias."
        pageHref={href}
        slotHref={(slot) => `${base}/remarcar?${new URLSearchParams({ inicio: slot.toISOString() })}`}
      />
    </>
  );
}
