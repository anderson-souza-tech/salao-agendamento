import { Prisma, type PrismaClient } from '@/generated/prisma/client';

const MAX_ATTEMPTS = 5;

export function isPrismaError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/** READ COMMITTED: depois de obter a trava, as leituras enxergam o que o concorrente gravou. */
export async function inTransaction<T>(db: PrismaClient, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(work, { isolationLevel: 'ReadCommitted' });
    } catch (error) {
      if (!isPrismaError(error, 'P2034') || attempt === MAX_ATTEMPTS) throw error; // P2034 = deadlock
    }
  }
}
