import Link from 'next/link';
import { getDb } from '@/db';
import { duration, money } from '@/format';
import { requireAdmin } from '../../session';
import { AdminForm } from '../AdminForm';
import { saveCategoryAction } from './actions';

export const dynamic = 'force-dynamic';

export default async function Services({ searchParams }: PageProps<'/admin/servicos'>) {
  await requireAdmin();
  const categories = await getDb().category.findMany({
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    include: { services: { orderBy: { id: 'asc' } } },
  });
  const saved = (await searchParams).aviso === 'salvo';
  return (
    <>
      <h1 className="text-3xl">Serviços</h1>
      <div role="status">{saved && <p className="bg-accent-soft border-accent mt-4 border-l-4 p-4">Alterações salvas.</p>}</div>
      <Link className="button mt-4" prefetch={false} href="/admin/servicos/novo">
        Novo serviço
      </Link>
      {categories.map((category) => (
        <section key={category.id} aria-labelledby={`categoria-${category.id}`} className="mt-8">
          <h2 id={`categoria-${category.id}`} className="text-xl">
            {category.name}
          </h2>
          <ul className="border-line divide-line mt-2 divide-y border-y">
            {category.services.map((service) => (
              <li key={service.id}>
                <Link
                  prefetch={false}
                  href={`/admin/servicos/${service.id}`}
                  className="hover:bg-accent-soft flex flex-wrap justify-between gap-x-4 px-2 py-3"
                >
                  <span className="font-semibold">{service.name}</span>
                  <span>
                    {duration(service.durationMin)} · {money(service.priceCents)} · {service.active ? 'Ativo' : 'Inativo'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <details className="mt-2">
            <summary className="min-h-11 cursor-pointer py-2">Renomear {category.name}</summary>
            <AdminForm action={saveCategoryAction} submit="Salvar nome" label={`Renomear ${category.name}`}>
              <input type="hidden" name="id" value={category.id} />
              <label htmlFor={`nome-${category.id}`} className="font-semibold">
                Nome da categoria
              </label>
              <input key={category.name} id={`nome-${category.id}`} name="name" defaultValue={category.name} className="field" />
            </AdminForm>
          </details>
        </section>
      ))}
      <section aria-labelledby="titulo-nova" className="mt-10">
        <h2 id="titulo-nova" className="text-xl">
          Nova categoria
        </h2>
        <AdminForm key={categories.length} action={saveCategoryAction} submit="Criar categoria" label="Nova categoria">
          <label htmlFor="nova-categoria" className="font-semibold">
            Nome
          </label>
          <input id="nova-categoria" name="name" className="field" />
        </AdminForm>
      </section>
    </>
  );
}
