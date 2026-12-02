import { notFound } from 'next/navigation';
import { getDb } from '@/db';
import { WEEKDAYS } from '@/domain/adminForms';
import { parseId } from '@/domain/params';
import { requireAdmin } from '../../../session';
import { AdminForm } from '../../AdminForm';
import { saveProfessionalAction } from '../actions';

export const dynamic = 'force-dynamic';

const hhmm = (min: number | undefined) =>
  min === undefined ? '' : `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

export default async function EditProfessional({ params }: PageProps<'/admin/profissionais/[id]'>) {
  await requireAdmin();
  const db = getDb();
  const raw = (await params).id;
  const id = parseId(raw);
  const professional =
    id === null ? null : await db.professional.findUnique({ where: { id }, include: { services: true, shifts: { orderBy: { startMin: 'asc' } } } });
  if (!professional && raw !== 'novo') notFound();
  const services = await db.service.findMany({ orderBy: [{ categoryId: 'asc' }, { id: 'asc' }] });
  const performs = new Set(professional?.services.map((s) => s.serviceId));

  return (
    <>
      <h1 className="mb-6 text-3xl">{professional ? 'Editar profissional' : 'Novo profissional'}</h1>
      <AdminForm action={saveProfessionalAction} submit="Salvar profissional" label="Profissional">
        {professional && <input type="hidden" name="id" value={professional.id} />}
        <label htmlFor="name" className="font-semibold">
          Nome
        </label>
        <input id="name" name="name" defaultValue={professional?.name} className="field" />
        <label className="mt-4 flex min-h-11 items-center gap-3">
          <input type="checkbox" name="active" defaultChecked={professional?.active ?? true} className="accent-accent size-6" />
          Recebe agendamentos
        </label>

        <fieldset className="mt-4">
          <legend className="font-semibold">Serviços que realiza</legend>
          {services.map((service) => (
            <label key={service.id} className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                name="services"
                value={service.id}
                defaultChecked={performs.has(service.id)}
                className="accent-accent size-6"
              />
              {service.name}
              {!service.active && ' (inativo)'}
            </label>
          ))}
        </fieldset>

        {WEEKDAYS.map((label, weekday) => {
          const day = professional?.shifts.filter((s) => s.weekday === weekday) ?? [];
          return (
            <fieldset key={label} className="mt-4">
              <legend className="font-semibold">{label[0]!.toUpperCase() + label.slice(1)}</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {(['a', 'b'] as const).flatMap((part, index) =>
                  (['inicio', 'fim'] as const).map((edge) => (
                    <label key={part + edge} className="text-sm">
                      {index === 0 ? '1º período' : '2º período'}, {edge === 'inicio' ? 'início' : 'fim'}
                      <input
                        type="time"
                        step={900}
                        name={`${weekday}-${part}-${edge}`}
                        defaultValue={hhmm(edge === 'inicio' ? day[index]?.startMin : day[index]?.endMin)}
                        className="field text-base"
                      />
                    </label>
                  )),
                )}
              </div>
            </fieldset>
          );
        })}
        <p className="text-muted mt-2 text-sm">Deixe em branco os dias sem atendimento. Agendamentos já feitos não mudam.</p>
      </AdminForm>
    </>
  );
}
