import type { NextConfig } from 'next';

const isHttps = process.env.APP_URL?.startsWith('https://') ?? false;

const common = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  // Não usar no-referrer: formulários sem JavaScript enviariam Origin nulo e seriam recusados.
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  ...(isHttps ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
];

// Nestas páginas há dados pessoais ou o próprio endereço dá acesso.
const restricted = [
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
  { key: 'Cache-Control', value: 'private, no-store' },
];

const config: NextConfig = {
  poweredByHeader: false,
  // Na imagem Docker: servidor enxuto, só com o necessário para rodar (ver Dockerfile).
  ...(process.env.NEXT_OUTPUT === 'standalone' ? { output: 'standalone' as const } : {}),
  turbopack: { root: import.meta.dirname },
  async headers() {
    return [
      { source: '/:path*', headers: common },
      ...['/agendamento/:path*', '/reserva/:path*', '/admin/:path*', '/admin'].map((source) => ({ source, headers: restricted })),
    ];
  },
};

export default config;
