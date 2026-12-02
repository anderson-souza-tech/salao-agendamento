import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';

const isDev = process.env.NODE_ENV === 'development';
const isHttps = process.env.APP_URL?.startsWith('https://') ?? false;

function policy(nonce: string): string {
  return [
    "default-src 'self'",
    // O modo de desenvolvimento do React precisa de eval; em produção ele é proibido.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    // O formulário de pagamento termina em um redirecionamento, que também passa por esta regra.
    "form-action 'self' https://*.mercadopago.com.br https://*.mercadopago.com",
    ...(isHttps ? ['upgrade-insecure-requests'] : []),
  ].join('; ');
}

export function proxy(request: NextRequest) {
  const csp = policy(randomBytes(18).toString('base64'));
  // O Next lê o nonce do cabeçalho da requisição para marcar os próprios scripts.
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|api/).*)'] };
