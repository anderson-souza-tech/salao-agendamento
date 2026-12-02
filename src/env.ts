import { z } from 'zod';

export function isLocalUrl(url: string): boolean {
  const { hostname } = new URL(url);
  return hostname === 'localhost' || hostname === '127.0.0.1';
}

const schema = z
  .object({
    DATABASE_URL: z.string().startsWith('mysql://'),
    APP_URL: z.url({ protocol: /^https?$/ }),
    PAYMENTS_MODE: z.enum(['fake', 'mercadopago']),
    MP_ACCESS_TOKEN: z.string().optional(),
    MP_WEBHOOK_SECRET: z.string().min(1),
    MAIL_MODE: z.enum(['file', 'smtp']),
    SMTP_URL: z.string().regex(/^smtps?:\/\//).optional(),
    MAIL_FROM: z.string().optional(),
  })
  .superRefine((env, context) => {
    const fail = (name: string) => context.addIssue({ code: 'custom', path: [name], message: 'inválida' });
    if (env.PAYMENTS_MODE === 'fake' && !isLocalUrl(env.APP_URL)) fail('PAYMENTS_MODE');
    if (env.PAYMENTS_MODE === 'mercadopago' && !env.MP_ACCESS_TOKEN) fail('MP_ACCESS_TOKEN');
    if (env.MAIL_MODE === 'file' && !isLocalUrl(env.APP_URL)) fail('MAIL_MODE');
    if (env.MAIL_MODE === 'smtp' && !env.SMTP_URL) fail('SMTP_URL');
    if (env.MAIL_MODE === 'smtp' && !env.MAIL_FROM) fail('MAIL_FROM');
    // O segredo do arquivo de exemplo é público.
    if (env.PAYMENTS_MODE === 'mercadopago' && env.MP_WEBHOOK_SECRET.startsWith('segredo-local')) fail('MP_WEBHOOK_SECRET');
  });

export type Env = z.infer<typeof schema>;

export function parseEnv(source: Record<string, string | undefined>): Env {
  // Variável vazia (SMTP_URL= no .env ou no compose) conta como ausente.
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ''));
  const result = schema.safeParse(present);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    throw new Error(`Variáveis de ambiente ausentes ou inválidas: ${names.join(', ')}`);
  }
  return result.data;
}
