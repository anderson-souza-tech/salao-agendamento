import { createHash, randomBytes } from 'node:crypto';
import type { PrismaClient } from '@/generated/prisma/client';

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Cria um link novo a cada envio. O token só existe na mensagem; no banco fica o hash.
 * Os links anteriores continuam valendo: uma mensagem dada como falha pode ter chegado.
 */
export async function issueToken(db: PrismaClient, bookingId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.manageToken.create({ data: { hash: hashOf(token), bookingId } });
  return token;
}

export async function findByToken(db: PrismaClient, token: string) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const found = await db.manageToken.findUnique({
    where: { hash: hashOf(token) },
    include: { booking: { include: { service: true, professional: true, payment: true } } },
  });
  return found?.booking ?? null;
}
