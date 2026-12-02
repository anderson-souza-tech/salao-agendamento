import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { money } from '@/format';
import { getFakeGateway } from '@/integrations/payments';
import { payAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Simulador de pagamento', robots: { index: false } };

/** Só existe com PAYMENTS_MODE=fake, que por sua vez só é aceito em endereço local. */
export default async function Simulator({ params }: PageProps<'/simulador/[preference]'>) {
  const { preference } = await params;
  const checkout = getFakeGateway()?.checkouts.get(preference);
  if (!checkout) notFound();
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-3xl">Simulador de pagamento</h1>
      <p className="mt-2">Nenhuma cobrança real será feita.</p>
      <p className="mt-4 font-semibold">
        {checkout.title}: {money(checkout.amountCents)}
      </p>
      <form action={payAction} className="mt-6 flex flex-wrap gap-2">
        <input type="hidden" name="preference" value={preference} />
        <button className="button" name="outcome" value="approved">Aprovar</button>
        <button className="choice" name="outcome" value="rejected">Recusar</button>
        <button className="choice" name="outcome" value="mismatch">Aprovar com valor errado</button>
        <button className="choice" name="outcome" value="silent">Voltar sem pagar</button>
      </form>
    </main>
  );
}
