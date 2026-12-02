import Link from 'next/link';
import { SALON } from '@/content/salon';

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#conteudo" className="bg-panel sr-only p-3 focus:not-sr-only focus:absolute focus:left-2 focus:top-2">
        Ir para o conteúdo
      </a>
      <header className="border-line bg-panel border-b">
        <div className="mx-auto flex min-h-14 max-w-3xl items-center px-4">
          <Link href="/" className="font-display text-lg">
            {SALON.name}
          </Link>
        </div>
      </header>
      <main id="conteudo" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-8 outline-none">
        {children}
      </main>
      <footer className="border-line border-t">
        <ul className="mx-auto flex max-w-3xl flex-wrap gap-x-6 px-4 py-2">
          <li>
            <Link href="/politica" prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-4">
              Política de cancelamento
            </Link>
          </li>
          <li>
            <Link href="/privacidade" prefetch={false} className="inline-flex min-h-11 items-center underline underline-offset-4">
              Privacidade
            </Link>
          </li>
        </ul>
      </footer>
    </>
  );
}
