import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from './generated/prisma/client';

export function createDb(databaseUrl: string): PrismaClient {
  const url = new URL(databaseUrl);
  const isLocal = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  const adapter = new PrismaMariaDb({
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    connectionLimit: 10,
    // Buscar a chave pública do servidor sem TLS só é seguro na própria máquina.
    allowPublicKeyRetrieval: isLocal,
  });
  return new PrismaClient({ adapter, errorFormat: 'minimal', transactionOptions: { maxWait: 15_000, timeout: 20_000 } });
}

const globalForDb = globalThis as unknown as { db?: PrismaClient };

/** Conexão única por processo, inclusive nas recargas do modo de desenvolvimento. */
export function getDb(): PrismaClient {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL ausente');
  return (globalForDb.db ??= createDb(process.env.DATABASE_URL));
}
