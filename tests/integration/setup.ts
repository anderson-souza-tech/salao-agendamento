import { execSync } from 'node:child_process';
import { afterAll, beforeAll } from 'vitest';
import { createDb } from '@/db';

// Endereço fixo de propósito: os testes apagam tabelas e nunca podem usar outro banco.
const TEST_URL = 'mysql://salao:salao_local@127.0.0.1:3307/salao_test';
process.env.DATABASE_URL = TEST_URL;

export const db = createDb(TEST_URL);

export async function resetDb() {
  await db.$transaction([
    db.loginAttempt.deleteMany(),
    db.adminSession.deleteMany(),
    db.adminUser.deleteMany(),
    db.outbox.deleteMany(),
    db.paymentEvent.deleteMany(),
    db.rateCounter.deleteMany(),
    db.alert.deleteMany(),
    db.manageToken.deleteMany(),
    db.payment.deleteMany(),
    db.bookingBlock.deleteMany(),
    db.booking.deleteMany(),
    db.timeOff.deleteMany(),
    db.shift.deleteMany(),
    db.professionalService.deleteMany(),
    db.professional.deleteMany(),
    db.service.deleteMany(),
    db.category.deleteMany(),
  ]);
}

beforeAll(() => {
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: TEST_URL }, stdio: 'pipe' });
});

afterAll(() => db.$disconnect());
