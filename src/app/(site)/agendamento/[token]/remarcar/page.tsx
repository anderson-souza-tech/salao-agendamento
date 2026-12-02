import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getDb } from '@/db';
import { isRefundable } from '@/domain/booking';
import { clampDate, parseInstant } from '@/domain/params';
import { longDate, time } from '@/format';
import { findByToken } from '@/services/manageToken';
import { getRescheduleWeek } from '@/services/reschedule';
import { WeekPicker } from '../../../WeekPicker';
import { rescheduleAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function Reschedule({ params, searchParams }: PageProps<'/agendamento/[token]/remarcar'>) {
  const { token } = await params;
  const query = await searchParams;
  const db = getDb();
  const booking = await findByToken(db, token, new Date());
  if (!booking) notFound();
  const now = new Date();
  const base = `/agendamento/${token}`;
  if (booking.status !== 'CONFIRMED' || !isRefundable(booking.startsAt, now)) redirect(base);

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
        <form action={rescheduleAction} className="mt-6 flex flex-wrap gap-3">
          <input type="hidden" name="token" value={token} />
          <input type="hidden" name="startsAt" value={chosen.toISOString()} />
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
      </div>
      <p className="mt-2">
        {booking.service.name} com {booking.professional.name}. Horário atual: {current}.
      </p>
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
