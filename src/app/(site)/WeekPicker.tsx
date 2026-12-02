import { DateTime } from 'luxon';
import Link from 'next/link';
import { ZONE } from '@/domain/availability';
import { clampDate } from '@/domain/params';
import { dayLabel, time } from '@/format';

type Props = {
  week: { date: string; slots: Date[] }[];
  from: string;
  day: unknown;
  now: Date;
  emptyHint: string;
  /** Endereço da mesma página com outra semana ou outro dia. */
  pageHref: (over: { semana: string } | { dia: string }) => string;
  slotHref: (slot: Date) => string;
};

const addDays = (date: string, days: number) => DateTime.fromISO(date, { zone: ZONE }).plus({ days }).toISODate()!;

export function WeekPicker({ week, from, day, now, emptyHint, pageHref, slotHref }: Props) {
  const selected = week.find((d) => d.date === day) ?? week.find((d) => d.slots.length > 0);
  const today = clampDate(undefined, now);
  const next = addDays(from, 7);
  const hasNext = clampDate(next, now) === next;

  return (
    <>
      <nav aria-labelledby="titulo-dia" className="mt-8">
        <h2 id="titulo-dia" className="text-xl">
          Que dia?
        </h2>
        <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-7">
          {week.map(({ date, slots }) => {
            const label = dayLabel(date);
            const content = (
              <>
                <span className="text-sm">{label.weekday}</span>
                <span className="tabular-nums">{label.day}</span>
              </>
            );
            return (
              <li key={date}>
                {slots.length === 0 ? (
                  <span className="text-muted flex min-h-14 flex-col items-center justify-center line-through">
                    {content}
                    <span className="sr-only">, sem horários</span>
                  </span>
                ) : (
                  <Link
                    className="choice min-h-14 w-full flex-col"
                    scroll={false}
                    prefetch={false}
                    href={pageHref({ dia: date })}
                    aria-current={date === selected?.date ? 'date' : undefined}
                  >
                    {content}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-3 flex justify-between gap-2">
          {from > today ? (
            <Link className="choice" scroll={false} prefetch={false} href={pageHref({ semana: clampDate(addDays(from, -7), now) })}>
              Dias anteriores
            </Link>
          ) : (
            <span />
          )}
          {hasNext && (
            <Link className="choice" scroll={false} prefetch={false} href={pageHref({ semana: next })}>
              Próximos dias
            </Link>
          )}
        </div>
      </nav>

      <section aria-labelledby="titulo-horario" className="mt-8">
        <h2 id="titulo-horario" className="text-xl">
          {selected ? `Horários de ${dayLabel(selected.date).long}` : 'Horários'}
        </h2>
        {selected && selected.slots.length > 0 ? (
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
            {selected.slots.map((slot) => (
              <li key={slot.toISOString()}>
                <Link className="choice w-full tabular-nums" prefetch={false} href={slotHref(slot)}>
                  {time(slot)}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="text-muted mt-3">
            Não há horários livres nestes dias. {emptyHint}
          </p>
        )}
      </section>
    </>
  );
}
