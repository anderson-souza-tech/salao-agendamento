import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getDb } from '@/db';
import { isLocalUrl, parseEnv } from '@/env';
import { findSession, SESSION_MS } from '@/services/auth';

const COOKIE = 'admin_session';

export async function readToken(): Promise<string | undefined> {
  return (await cookies()).get(COOKIE)?.value;
}

/** Obrigatório no início de toda página e ação do painel. */
export async function requireAdmin(): Promise<{ email: string }> {
  const session = await findSession(getDb(), await readToken(), new Date());
  if (!session) redirect('/admin/login');
  return session;
}

const options = () => ({
  httpOnly: true,
  sameSite: 'strict' as const,
  secure: !isLocalUrl(parseEnv(process.env).APP_URL),
  path: '/admin',
});

export async function writeToken(token: string) {
  (await cookies()).set(COOKIE, token, { ...options(), maxAge: SESSION_MS / 1000 });
}

export async function clearToken() {
  (await cookies()).set(COOKIE, '', { ...options(), maxAge: 0 });
}
