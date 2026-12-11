import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BOOKING_LABEL, PAYMENT_LABEL } from '@/content/labels';
import { SALON } from '@/content/salon';
import { getDb } from '@/db';
import { customerRights } from '@/domain/booking';
import { longDate, money, time } from '@/format';
import type { PaymentStatus } from '@/generated/prisma/enums';
import { findByToken } from '@/services/manageToken';

export const dynamic = 'force-dynamic';

const NOTICE: Record<string, string> = {
  remarcado: 'Agendamento remarcado. Enviamos a confirmação por e-mail.',
  cancelado: 'Agendamento cancelado. Enviamos a confirmação por e-mail.',
};

/** O cliente não precisa saber de uma falha que o sistema ainda está resolvendo. */
function paymentLabel(status: PaymentStatus | undefined): string {
  if (!status) return 'Não iniciado';
  return PAYMENT_LABEL[status === 'REFUND_FAILED' ? 'REFUND_PENDING' : status];
}

export default async function Manage({ params, searchParams }: PageProps<'/agendamento/[token]'>) {
  const { token } = await params;
  const now = new Date();
  const booking = await findByToken(getDb(), token, now);
  if (!booking) notFound();

  const isUpcoming = booking.status === 'CONFIRMED' && booking.startsAt > now;
  const rights = customerRights(booking, now);
  const notice = NOTICE[String((await searchParams).aviso)];
  const rows = [
    ['Situação', BOOKING_LABEL[booking.status]],
    ['Serviço', booking.service.name],
    ['Profissional', booking.professional.name],
    ['Data', longDate(booking.startsAt)],
    ['Horário', time(booking.startsAt)],
    ['Valor', money(booking.priceCents)],
    ['Pagamento', paymentLabel(booking.payment?.status)],
    ['Endereço', SALON.address],
  ];

  return (
    <>
      <h1 className="text-3xl">Seu agendamento</h1>
      <div role="status">
        {notice && <p className="bg-accent-soft border-accent mt-4 border-l-4 p-4">{notice}</p>}
      </div>
      <dl className="border-line divide-line mt-6 divide-y border-y">
        {rows.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-4 py-2">
            <dt className="text-muted">{term}</dt>
            <dd className="text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      {isUpcoming && (
        <div className="mt-6 flex flex-wrap gap-3">
          {rights.reschedule && (
            <Link className="button" prefetch={false} href={`/agendamento/${token}/remarcar`}>
              Remarcar
            </Link>
          )}
          <Link className="choice min-h-12 px-6" prefetch={false} href={`/agendamento/${token}/cancelar`}>
            Cancelar
          </Link>
        </div>
      )}
      {isUpcoming && rights.lateReschedule && (
        <p className="text-muted mt-4">
          Faltam menos de 24 horas: o cancelamento não tem reembolso, mas você ainda pode remarcar uma única vez.
        </p>
      )}
      {isUpcoming && booking.lateRescheduledAt && (
        <p className="text-muted mt-4">
          Este agendamento já foi remarcado com menos de 24 horas de antecedência: não pode ser remarcado de novo, e o
          cancelamento não tem reembolso.
        </p>
      )}
    </>
  );
}
