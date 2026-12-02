import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db';
import { longDate, money, time } from '@/format';
import { payBooking } from './actions';
import { Refresher } from './Refresher';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Sua reserva', robots: { index: false, follow: false }, referrer: 'same-origin' };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const REFUND = ['REFUND_PENDING', 'REFUNDED', 'REFUND_FAILED'];

/** Só mostra o que está no banco: voltar do pagamento, por si só, não confirma nada. Sem dados pessoais. */
export default async function Reservation({ params, searchParams }: PageProps<'/reserva/[id]'>) {
  const { id } = await params;
  const booking = UUID.test(id)
    ? await getDb().booking.findUnique({
        where: { id },
        select: {
          status: true, startsAt: true, holdExpiresAt: true, priceCents: true,
          service: { select: { id: true, name: true } },
          professional: { select: { name: true } },
          payment: { select: { status: true } },
        },
      })
    : null;
  if (!booking) notFound();

  const isHeld = booking.status === 'RESERVED' && booking.holdExpiresAt > new Date();
  const payment = booking.payment?.status;
  const price = money(booking.priceCents);
  const summary = (
    <p className="mt-4">
      {booking.service.name} com {booking.professional.name}, {longDate(booking.startsAt)}, às {time(booking.startsAt)}.
    </p>
  );
  const another = (
    <Link href={`/agendar/${booking.service.id}`} className="button mt-6">
      Escolher outro horário
    </Link>
  );

  if (booking.status === 'CONFIRMED' || booking.status === 'COMPLETED') {
    return (
      <div role="status">
        <h1 className="text-3xl">Agendamento confirmado</h1>
        {summary}
        <p className="mt-2">Pagamento de {price} recebido.</p>
      </div>
    );
  }
  if (payment && REFUND.includes(payment)) {
    const isCanceled = booking.status === 'CANCELED';
    return (
      <div role="status">
        <h1 className="text-3xl">{isCanceled ? 'Agendamento cancelado' : 'O horário não está mais disponível'}</h1>
        {summary}
        <p className="mt-2">
          Seu pagamento de {price} {payment === 'REFUNDED' ? 'foi devolvido.' : 'será devolvido integralmente.'}
        </p>
        {another}
      </div>
    );
  }
  if (!isHeld) {
    return (
      <>
        <h1 className="text-3xl">Esta reserva não está mais ativa</h1>
        <p className="mt-2">Se você acabou de pagar, aguarde: esta página será atualizada.</p>
        {another}
        {payment && <Refresher />}
      </>
    );
  }
  return (
    <>
      <h1 className="text-3xl">Horário reservado até {time(booking.holdExpiresAt)}</h1>
      {summary}
      <p className="mt-2 font-semibold">Total: {price}</p>
      <div role="status">
        {(await searchParams).falha === 'pagamento' && (
          <p className="bg-danger-soft border-danger mt-6 border-l-4 p-4">
            Não foi possível abrir o pagamento. Tente de novo.
          </p>
        )}
        {payment === 'REJECTED' && (
          <p className="bg-danger-soft border-danger mt-6 border-l-4 p-4">
            O pagamento foi recusado. Tente outra forma de pagamento.
          </p>
        )}
        {payment === 'PENDING' && (
          <p className="bg-accent-soft border-accent mt-6 border-l-4 p-4">
            Aguardando o pagamento. Se você já pagou, não pague de novo: esta página será atualizada.
          </p>
        )}
      </div>
      <form action={payBooking}>
        <input type="hidden" name="id" value={id} />
        <button className="button mt-6 w-full sm:w-auto">Ir para o pagamento</button>
      </form>
      {payment && <Refresher />}
    </>
  );
}
