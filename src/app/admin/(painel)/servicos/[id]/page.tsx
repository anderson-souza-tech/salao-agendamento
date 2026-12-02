import { notFound } from 'next/navigation';
import { getDb } from '@/db';
import { parseId } from '@/domain/params';
import { requireAdmin } from '../../../session';
import { AdminForm } from '../../AdminForm';
import { saveServiceAction } from '../actions';

export const dynamic = 'force-dynamic';

export default async function EditService({ params }: PageProps<'/admin/servicos/[id]'>) {
  await requireAdmin();
  const db = getDb();
  const raw = (await params).id;
  const id = parseId(raw);
  const service = id === null ? null : await db.service.findUnique({ where: { id } });
  if (!service && raw !== 'novo') notFound();
  const categories = await db.category.findMany({ orderBy: { position: 'asc' } });
  const price = service ? (service.priceCents / 100).toFixed(2).replace('.', ',') : '';

  return (
    <>
      <h1 className="mb-6 text-3xl">{service ? 'Editar serviço' : 'Novo serviço'}</h1>
      <AdminForm action={saveServiceAction} submit="Salvar serviço" label="Serviço">
        {service && <input type="hidden" name="id" value={service.id} />}
        <label htmlFor="name" className="font-semibold">
          Nome
        </label>
        <input id="name" name="name" defaultValue={service?.name} className="field" />
        <label htmlFor="categoryId" className="mt-4 block font-semibold">
          Categoria
        </label>
        <select id="categoryId" name="categoryId" defaultValue={service?.categoryId} className="field">
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <label htmlFor="description" className="mt-4 block font-semibold">
          Descrição
        </label>
        <textarea id="description" name="description" rows={3} defaultValue={service?.description} className="field py-2" />
        <label htmlFor="durationMin" className="mt-4 block font-semibold">
          Duração em minutos
        </label>
        <input
          id="durationMin"
          name="durationMin"
          type="number"
          step={15}
          min={15}
          max={480}
          defaultValue={service?.durationMin ?? 60}
          className="field"
        />
        <label htmlFor="price" className="mt-4 block font-semibold">
          Preço em reais
        </label>
        <input id="price" name="price" inputMode="decimal" defaultValue={price} className="field" />
        <label className="mt-4 flex min-h-11 items-center gap-3">
          <input type="checkbox" name="active" defaultChecked={service?.active ?? true} className="accent-accent size-6" />
          Oferecer no site
        </label>
        <p className="text-muted mt-2 text-sm">Mudanças valem para novos agendamentos. Os já feitos não mudam.</p>
      </AdminForm>
    </>
  );
}
