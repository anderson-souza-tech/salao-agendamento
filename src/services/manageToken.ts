import { createHash, randomBytes } from 'node:crypto';
import { isManageLinkValid } from '@/domain/booking';
import type { PrismaClient } from '@/generated/prisma/client';

const hashOf = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Cria um link novo a cada envio. O token só existe na mensagem; no banco fica o hash.
 * Os links anteriores continuam valendo: uma mensagem dada como falha pode ter chegado.
 * Todos expiram 7 dias depois do fim do horário (ver isManageLinkValid).
 */
export async function issueToken(db: PrismaClient, bookingId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await db.manageToken.create({ data: { hash: hashOf(token), bookingId } });
  return token;
}

export async function findByToken(db: PrismaClient, token: string, now: Date) {
  if (!/^[\w-]{43}$/.test(token)) return null;
  const found = await db.manageToken.findUnique({
    where: { hash: hashOf(token) },
    include: { booking: { include: { service: true, professional: true, payment: true } } },
  });
  if (!found || !isManageLinkValid(found.booking.endsAt, now)) return null;
  return found.booking;
}
