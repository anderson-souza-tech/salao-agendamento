import Link from 'next/link';
import { getDb } from '@/db';
import { duration, money } from '@/format';
import { getCatalog } from '@/services/availability';

export const dynamic = 'force-dynamic';

export default async function Home() {
  const catalog = await getCatalog(getDb());
  return (
    <>
      <h1 className="text-3xl">Agende seu horário</h1>
      <p className="text-muted mt-2">Escolha o serviço para ver os horários livres.</p>
      {catalog.length === 0 && <p className="border-line mt-8 border-t pt-6">Nenhum serviço disponível no momento.</p>}
      {catalog.map((category) => (
        <section key={category.id} aria-labelledby={`categoria-${category.id}`} className="mt-8">
          <h2 id={`categoria-${category.id}`} className="text-xl">
            {category.name}
          </h2>
          <ul className="border-line divide-line mt-3 divide-y border-y">
            {category.services.map((service) => (
              <li key={service.id}>
                <Link
                  href={`/agendar/${service.id}`}
                  className="hover:bg-accent-soft flex min-h-16 items-center justify-between gap-4 px-2 py-4"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold">{service.name}</span>
                    <span className="text-muted block text-sm">{service.description}</span>
                    <span className="text-muted block text-sm">{duration(service.durationMin)}</span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{money(service.priceCents)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
