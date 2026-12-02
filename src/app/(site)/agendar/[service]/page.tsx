import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db';
import { ANY_PROFESSIONAL, clampDate, parseId, parseProfessional } from '@/domain/params';
import { duration, money } from '@/format';
import { findCandidates, getBookableService, getWeek } from '@/services/availability';
import { WeekPicker } from '../../WeekPicker';

export const dynamic = 'force-dynamic';

export default async function ChooseTime({ params, searchParams }: PageProps<'/agendar/[service]'>) {
  const db = getDb();
  const query = await searchParams;
  const serviceId = parseId((await params).service);
  const service = serviceId && (await getBookableService(db, serviceId));
  if (!service) notFound();

  const now = new Date();
  const professionals = await findCandidates(db, service.id, null);
  const asked = parseProfessional(query.profissional) ?? null;
  const professionalId = professionals.some((p) => p.id === asked) ? asked : null;
  const from = clampDate(query.semana, now);
  const week = await getWeek(db, { serviceId: service.id, professionalId, from, now });

  const base = `/agendar/${service.id}`;
  const professionalParam = professionalId === null ? ANY_PROFESSIONAL : String(professionalId);
  const href = (over: Record<string, string>) =>
    `${base}?${new URLSearchParams({ profissional: professionalParam, semana: from, ...over })}`;
  const options = [{ id: null, name: 'Qualquer profissional' }, ...professionals];

  return (
    <>
      <Link href="/" className="text-accent underline underline-offset-4">
        Trocar serviço
      </Link>
      <h1 className="mt-4 text-3xl">{service.name}</h1>
      <p className="text-muted mt-1">
        {duration(service.durationMin)} · {money(service.priceCents)}
      </p>

      <nav aria-labelledby="titulo-profissional" className="mt-8">
        <h2 id="titulo-profissional" className="text-xl">
          Com quem?
        </h2>
        <ul className="mt-3 flex flex-wrap gap-2">
          {options.map(({ id, name }) => (
            <li key={id ?? ANY_PROFESSIONAL}>
              <Link
                className="choice"
                scroll={false}
                href={href({ profissional: id === null ? ANY_PROFESSIONAL : String(id) })}
                aria-current={id === professionalId ? 'true' : undefined}
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <WeekPicker
        week={week}
        from={from}
        day={query.dia}
        now={now}
        emptyHint="Veja outros dias ou escolha outro profissional."
        pageHref={href}
        slotHref={(slot) =>
          `${base}/dados?${new URLSearchParams({ profissional: professionalParam, inicio: slot.toISOString() })}`
        }
      />
    </>
  );
}
