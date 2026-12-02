import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <h1 className="text-3xl">Página não encontrada</h1>
      <p className="mt-2">O endereço pode ter mudado ou o serviço não está mais disponível.</p>
      <Link href="/" className="button mt-6">
        Ver serviços
      </Link>
    </main>
  );
}
