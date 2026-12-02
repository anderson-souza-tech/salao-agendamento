import type { Metadata } from 'next';
import { loginAction } from './actions';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Entrar no painel', robots: { index: false } };

const ERRORS: Record<string, string> = {
  invalid: 'E-mail ou senha incorretos.',
  blocked: 'Muitas tentativas. Aguarde 15 minutos e tente de novo.',
};

export default async function Login({ searchParams }: PageProps<'/admin/login'>) {
  const error = ERRORS[String((await searchParams).erro)];
  return (
    <main className="mx-auto max-w-sm px-4 py-12">
      <h1 className="text-3xl">Painel do salão</h1>
      <div role="alert">{error && <p className="bg-danger-soft border-danger mt-4 border-l-4 p-4">{error}</p>}</div>
      <form action={loginAction} className="mt-6">
        <label htmlFor="email" className="font-semibold">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" required className="field" />
        <label htmlFor="password" className="mt-4 block font-semibold">Senha</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className="field" />
        <button className="button mt-6 w-full">Entrar</button>
      </form>
    </main>
  );
}
