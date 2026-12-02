import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { POLICY } from '@/content/policy';
import { getDb } from '@/db';
import { ANY_PROFESSIONAL, parseId, parseInstant, parseProfessional } from '@/domain/params';
import { duration, longDate, money, time } from '@/format';
import { findCandidates, getBookableService } from '@/services/availability';
import { CustomerForm } from './CustomerForm';

export const dynamic = 'force-dynamic';

export default async function CustomerData({ params, searchParams }: PageProps<'/agendar/[service]/dados'>) {
  const db = getDb();
  const query = await searchParams;
  const serviceId = parseId((await params).service);
  const service = serviceId && (await getBookableService(db, serviceId));
  if (!service) notFound();

  const back = `/agendar/${service.id}`;
  const startsAt = parseInstant(query.inicio);
  const professionalId = parseProfessional(query.profissional);
  if (!startsAt || professionalId === undefined) redirect(back);
  const [professional] = professionalId === null ? [null] : await findCandidates(db, service.id, professionalId);
  if (professional === undefined) redirect(back);

  const summary = [
    ['Serviço', `${service.name} (${duration(service.durationMin)})`],
    ['Profissional', professional?.name ?? 'Qualquer profissional'],
    ['Data', longDate(startsAt)],
    ['Horário', time(startsAt)],
    ['Total', money(service.priceCents)],
  ];

  return (
    <>
      <Link href={back} className="text-accent underline underline-offset-4">
        Trocar horário
      </Link>
      <h1 className="mt-4 text-3xl">Confira e informe seus dados</h1>

      <section aria-labelledby="titulo-resumo" className="mt-6">
        <h2 id="titulo-resumo" className="text-xl">
          Resumo
        </h2>
        <dl className="border-line divide-line mt-3 divide-y border-y">
          {summary.map(([term, value]) => (
            <div key={term} className="flex justify-between gap-4 py-2">
              <dt className="text-muted">{term}</dt>
              <dd className="text-right font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="titulo-politica" className="mt-8">
        <h2 id="titulo-politica" className="text-xl">
          Política de cancelamento
        </h2>
        <ul className="mt-3 list-disc space-y-1 pl-5">
          {POLICY.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <CustomerForm
        serviceId={service.id}
        professional={professionalId === null ? ANY_PROFESSIONAL : String(professionalId)}
        startsAt={startsAt.toISOString()}
        backHref={back}
      />
    </>
  );
}
