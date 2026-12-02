import { createDb } from '@/db';
import { parseEnv } from '@/env';
import { getMailer } from '@/integrations/email';
import { getGateway } from '@/integrations/payments';
import { processEvents } from '@/services/processEvents';
import { cleanUp } from './cleanup';
import { expireHolds } from './expire';
import { runOutbox } from './outbox';
import { reconcile } from './reconcile';
import { queueReminders } from './reminders';

// Executada a cada minuto. Cada etapa roda mesmo que a anterior falhe.
const env = parseEnv(process.env);
const db = createDb(env.DATABASE_URL);
const now = new Date();

const steps: [string, () => Promise<void>][] = [
  ['pagamentos', () => processEvents(db, getGateway(), now)],
  ['reconciliação', () => reconcile(db, getGateway(), now)],
  ['reservas vencidas', () => expireHolds(db, now)],
  ['lembretes', () => queueReminders(db, now)],
  ['limpeza', () => cleanUp(db, now)],
  ['fila', () => runOutbox(db, { mailer: getMailer(), gateway: getGateway(), appUrl: env.APP_URL }, now)],
];

for (const [name, step] of steps) {
  try {
    await step();
  } catch (error) {
    process.exitCode = 1;
    console.error(`Falha em ${name}: ${error instanceof Error ? error.name : 'erro desconhecido'}`);
  }
}
await db.$disconnect();
