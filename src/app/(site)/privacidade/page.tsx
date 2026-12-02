import type { Metadata } from 'next';
import { SALON } from '@/content/salon';

export const metadata: Metadata = { title: 'Privacidade' };

/** Descreve o que o sistema faz de fato. Prazo, contato e texto final dependem do salão e de revisão jurídica. */
export default function Privacy() {
  return (
    <>
      <h1 className="text-3xl">Privacidade</h1>
      <p className="bg-accent-soft border-accent mt-4 border-l-4 p-4">
        Texto provisório, sujeito a revisão jurídica antes da publicação.
      </p>
      <h2 className="mt-8 text-xl">Quais dados guardamos</h2>
      <p className="mt-2">
        Nome, celular, e-mail, agendamentos, situação do pagamento e o aceite da política de cancelamento. Para impedir abusos,
        guardamos por pouco tempo uma versão embaralhada do e-mail e do endereço de internet.
      </p>
      <h2 className="mt-8 text-xl">Para que usamos</h2>
      <p className="mt-2">Para marcar, confirmar, lembrar, remarcar, cancelar e reembolsar seu horário.</p>
      <h2 className="mt-8 text-xl">Com quem compartilhamos</h2>
      <p className="mt-2">
        O pagamento é feito na página do Mercado Pago: não recebemos dados do seu cartão. Um serviço de e-mail entrega as mensagens.
      </p>
      <h2 className="mt-8 text-xl">Cookies</h2>
      <p className="mt-2">O site não usa cookies para clientes nem ferramentas de rastreamento.</p>
      <h2 className="mt-8 text-xl">Por quanto tempo e como pedir exclusão</h2>
      <p className="mt-2">
        Prazo de guarda: {SALON.retention}. Pedidos sobre seus dados: {SALON.privacyContact}.
      </p>
    </>
  );
}
