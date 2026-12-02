import { getDb } from '@/db';
import { longDate, time } from '@/format';
import { requireAdmin } from '../../session';
import { AdminForm } from '../AdminForm';
import { createTimeOffAction, removeTimeOffAction } from './actions';

export const dynamic = 'force-dynamic';

const NOTICE: Record<string, string> = { salvo: 'Bloqueio criado.', removido: 'Bloqueio removido.' };

export default async function TimeOffs({ searchParams }: PageProps<'/admin/bloqueios'>) {
  await requireAdmin();
  const db = getDb();
  const professionals = await db.professional.findMany({ where: { active: true }, orderBy: { id: 'asc' } });
  const timeOffs = await db.timeOff.findMany({
    where: { endsAt: { gt: new Date() } },
    orderBy: { startsAt: 'asc' },
    include: { professional: true },
  });
  const notice = NOTICE[String((await searchParams).aviso)];

  return (
    <>
      <h1 className="text-3xl">Bloqueios e folgas</h1>
      <div role="status">{notice && <p className="bg-accent-soft border-accent mt-4 border-l-4 p-4">{notice}</p>}</div>
      <section aria-labelledby="titulo-novo" className="mt-6">
        <h2 id="titulo-novo" className="mb-3 text-xl">
          Novo bloqueio
        </h2>
        <AdminForm key={timeOffs.map((t) => t.id).join()} action={createTimeOffAction} submit="Bloquear" label="Novo bloqueio">
          <label htmlFor="professionalId" className="font-semibold">
            Profissional
          </label>
          <select id="professionalId" name="professionalId" className="field">
            {professionals.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <label htmlFor="startsAt" className="mt-4 block font-semibold">
            Início
          </label>
          <input id="startsAt" name="startsAt" type="datetime-local" className="field" />
          <label htmlFor="endsAt" className="mt-4 block font-semibold">
            Fim
          </label>
          <input id="endsAt" name="endsAt" type="datetime-local" className="field" />
          <label htmlFor="reason" className="mt-4 block font-semibold">
            Motivo (opcional, só o salão vê)
          </label>
          <input id="reason" name="reason" className="field" />
        </AdminForm>
      </section>

      <section aria-labelledby="titulo-lista" className="mt-10">
        <h2 id="titulo-lista" className="text-xl">
          Próximos bloqueios
        </h2>
        {timeOffs.length === 0 && <p className="text-muted mt-2">Nenhum bloqueio.</p>}
        <ul className="divide-line mt-2 divide-y">
          {timeOffs.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <strong>{t.professional.name}</strong>: de {longDate(t.startsAt)}, {time(t.startsAt)}, a {longDate(t.endsAt)},{' '}
                {time(t.endsAt)}
                {t.reason && ` (${t.reason})`}
              </span>
              <form action={removeTimeOffAction}>
                <input type="hidden" name="id" value={t.id} />
                <button className="choice">Remover</button>
              </form>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
