import type { Metadata } from 'next';
import { connection } from 'next/server';
import { SALON } from '@/content/salon';
import './globals.css';

export const metadata: Metadata = { title: `Agendamento | ${SALON.name}` };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Toda página é montada por requisição: o nonce da política de segurança muda a cada uma.
  await connection();
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
