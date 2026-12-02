import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BOOKING_LABEL, PAYMENT_LABEL } from '@/content/labels';
import { getDb } from '@/db';
import { isoDay, longDate, money, time } from '@/format';
import { requireAdmin } from '../../../session';
import { cancelBySalonAction, outcomeAction } from '../../actions';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const NOTICE: Record<string, string> = {
  marcado: 'Marcação salva.',
  cancelado: 'Agendamento cancelado. O reembolso e o aviso ao cliente foram solicitados.',
  recusado: 'Não foi possível: a situação do agendamento mudou.',
};

export default async function BookingDetail({ params, searchParams }: PageProps<'/admin/agendamento/[id]'>) {
  await requireAdmin();
  const { id } = await params;
  const booking = UUID.test(id)
    ? await getDb().booking.findUnique({ where: { id }, include: { service: true, professional: true, payment: true } })
    : null;
  if (!booking) notFound();

  const query = await searchParams;
  const notice = NOTICE[String(query.aviso)];
  const isConfirmed = booking.status === 'CONFIRMED';
  const hasStarted = booking.startsAt <= new Date();
  const rows = [
    ['Situação', BOOKING_LABEL[booking.status]],
    ['Serviço', booking.service.name],
    ['Profissional', booking.professional.name],
    ['Data', longDate(booking.startsAt)],
    ['Horário', `${time(booking.startsAt)} às ${time(booking.endsAt)}`],
    ['Cliente', booking.customerName],
    ['Celular', booking.customerPhone],
    ['E-mail', booking.customerEmail],
    ['Valor', money(booking.priceCents)],
    ['Pagamento', booking.payment ? PAYMENT_LABEL[booking.payment.status] : 'Não iniciado'],
    ['Nº no Mercado Pago', booking.payment?.providerId ?? 'Não há'],
  ];

  return (
    <>
      <Link href={`/admin?dia=${isoDay(booking.startsAt)}`} className="text-accent underline underline-offset-4">
        Voltar para a agenda
      </Link>
      <h1 className="mt-4 text-3xl">Agendamento</h1>
      <div role="status">{notice && <p className="bg-accent-soft border-accent mt-4 border-l-4 p-4">{notice}</p>}</div>
      <dl className="border-line divide-line mt-6 divide-y border-y">
        {rows.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-4 py-2">
            <dt className="text-muted">{term}</dt>
            <dd className="min-w-0 text-right font-semibold wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>

      {isConfirmed && hasStarted && (
        <form action={outcomeAction} className="mt-6 flex flex-wrap gap-3">
          <input type="hidden" name="id" value={id} />
          <button className="button" name="outcome" value="COMPLETED">Concluído</button>
          <button className="choice min-h-12 px-6" name="outcome" value="NO_SHOW">Não compareceu (sem reembolso)</button>
        </form>
      )}
      {isConfirmed && query.cancelar !== 'sim' && (
        <Link className="choice mt-6 min-h-12 px-6" prefetch={false} href={`/admin/agendamento/${id}?cancelar=sim`}>
          Cancelar pelo salão
        </Link>
      )}
      {isConfirmed && query.cancelar === 'sim' && (
        <form action={cancelBySalonAction} className="bg-danger-soft border-danger mt-6 border-l-4 p-4">
          <p>
            O cliente receberá de volta <strong>{money(booking.priceCents)}</strong> e um aviso por e-mail. Não é possível desfazer.
          </p>
          <input type="hidden" name="id" value={id} />
          <div className="mt-4 flex flex-wrap gap-3">
            <button className="button">Cancelar e reembolsar</button>
            <Link className="choice min-h-12 px-6" prefetch={false} href={`/admin/agendamento/${id}`}>
              Manter agendamento
            </Link>
          </div>
        </form>
      )}
    </>
  );
}
