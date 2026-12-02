import type { Metadata } from 'next';
import Link from 'next/link';
import { requireAdmin } from '../session';
import { logoutAction } from './actions';

export const metadata: Metadata = { title: 'Painel do salão', robots: { index: false, follow: false } };

const LINKS = [
  ['/admin', 'Agenda'],
  ['/admin/servicos', 'Serviços'],
  ['/admin/profissionais', 'Profissionais'],
  ['/admin/bloqueios', 'Bloqueios'],
] as const;

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <header className="border-line bg-panel border-b">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
          <nav aria-label="Painel">
            <ul className="flex flex-wrap gap-x-4">
              {LINKS.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} prefetch={false} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <form action={logoutAction} className="ml-auto">
            <button className="choice">Sair</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8">{children}</main>
    </>
  );
}
