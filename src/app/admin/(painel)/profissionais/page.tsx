import Link from 'next/link';
import { getDb } from '@/db';
import { requireAdmin } from '../../session';

export const dynamic = 'force-dynamic';

export default async function Professionals({ searchParams }: PageProps<'/admin/profissionais'>) {
  await requireAdmin();
  const professionals = await getDb().professional.findMany({
    orderBy: { id: 'asc' },
    include: { services: { include: { service: true } } },
  });
  const saved = (await searchParams).aviso === 'salvo';
  return (
    <>
      <h1 className="text-3xl">Profissionais</h1>
      <div role="status">{saved && <p className="bg-accent-soft border-accent mt-4 border-l-4 p-4">Alterações salvas.</p>}</div>
      <Link className="button mt-4" prefetch={false} href="/admin/profissionais/novo">
        Novo profissional
      </Link>
      <ul className="border-line divide-line mt-6 divide-y border-y">
        {professionals.map((p) => (
          <li key={p.id}>
            <Link
              prefetch={false}
              href={`/admin/profissionais/${p.id}`}
              className="hover:bg-accent-soft flex flex-wrap justify-between gap-x-4 px-2 py-3"
            >
              <span className="font-semibold">{p.name}</span>
              <span>
                {p.services.map((s) => s.service.name).join(', ') || 'Nenhum serviço'} · {p.active ? 'Ativo' : 'Inativo'}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
