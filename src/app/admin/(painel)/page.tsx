import { DateTime } from 'luxon';
import Link from 'next/link';
import { ALERT_LABEL, BOOKING_LABEL, PAYMENT_LABEL } from '@/content/labels';
import { getDb } from '@/db';
import { ZONE } from '@/domain/availability';
import { dayLabel, time } from '@/format';
import { getDay, listAlerts } from '@/services/adminBooking';
import { requireAdmin } from '../session';
import { resolveAlertAction } from './actions';

export const dynamic = 'force-dynamic';

function readDate(value: unknown, now: Date): string {
  const asked = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? DateTime.fromISO(value, { zone: ZONE }) : null;
  return (asked?.isValid ? asked : DateTime.fromJSDate(now, { zone: ZONE })).toISODate()!;
}

function providerId(details: unknown): string | null {
  const id = details !== null && typeof details === 'object' && 'providerId' in details ? details.providerId : null;
  return typeof id === 'string' ? id : null;
}

export default async function Agenda({ searchParams }: PageProps<'/admin'>) {
  await requireAdmin();
  const db = getDb();
  const now = new Date();
  const date = readDate((await searchParams).dia, now);
  const move = (days: number) => `/admin?dia=${DateTime.fromISO(date, { zone: ZONE }).plus({ days }).toISODate()}`;
  const [groups, alerts] = await Promise.all([getDay(db, date, now), listAlerts(db)]);

  return (
    <>
      {alerts.length > 0 && (
        <section aria-labelledby="titulo-alertas" className="bg-danger-soft border-danger mb-8 border-l-4 p-4">
          <h2 id="titulo-alertas" className="text-xl">
            Precisa da sua atenção
          </h2>
          <ul className="mt-2 space-y-3">
            {alerts.map((alert) => (
              <li key={alert.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {ALERT_LABEL[alert.kind] ?? alert.kind}
                  {providerId(alert.details) && ` Pagamento nº ${providerId(alert.details)}.`}
                </span>
                <form action={resolveAlertAction}>
                  <input type="hidden" name="id" value={alert.id} />
                  <button className="choice">Marcar como resolvido</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h1 className="text-3xl">Agenda</h1>
      <p className="mt-1 text-xl">{dayLabel(date).long}</p>
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Link className="choice" prefetch={false} href={move(-1)}>
          Dia anterior
        </Link>
        <Link className="choice" prefetch={false} href="/admin">
          Hoje
        </Link>
        <Link className="choice" prefetch={false} href={move(1)}>
          Próximo dia
        </Link>
        <form className="flex items-end gap-2">
          <label>
            <span className="block text-sm">Ir para</span>
            <input key={date} type="date" name="dia" defaultValue={date} className="field" />
          </label>
          <button className="choice min-h-12">Ir</button>
        </form>
      </div>

      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`profissional-${group.id}`} className="mt-8">
          <h2 id={`profissional-${group.id}`} className="text-xl">
            {group.name}
          </h2>
          {group.bookings.length === 0 ? (
            <p className="text-muted mt-2">Nenhum agendamento.</p>
          ) : (
            <ul className="border-line divide-line mt-2 divide-y border-y">
              {group.bookings.map((booking) => (
                <li key={booking.id}>
                  <Link
                    prefetch={false}
                    href={`/admin/agendamento/${booking.id}`}
                    className="hover:bg-accent-soft flex flex-wrap justify-between gap-x-4 px-2 py-3"
                  >
                    <span className="font-semibold tabular-nums">
                      {time(booking.startsAt)} às {time(booking.endsAt)}
                    </span>
                    <span className="min-w-40 grow">
                      {booking.customerName}, {booking.service.name}
                    </span>
                    <span>
                      {BOOKING_LABEL[booking.status]}
                      {booking.payment && ` · ${PAYMENT_LABEL[booking.payment.status]}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
