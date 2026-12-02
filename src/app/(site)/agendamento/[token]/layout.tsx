import type { Metadata } from 'next';

// O endereço é a chave de acesso: não pode ir para buscadores nem vazar como referência.
export const metadata: Metadata = {
  title: 'Seu agendamento',
  robots: { index: false, follow: false },
  referrer: 'same-origin',
};

export default function ManageLayout({ children }: { children: React.ReactNode }) {
  return children;
}
