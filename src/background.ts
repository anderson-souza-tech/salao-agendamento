import { getDb } from './db';
import { parseEnv } from './env';
import { getMailer } from './integrations/email';
import { getGateway } from './integrations/payments';
import { runOutbox } from './jobs/outbox';
import { processEvents } from './services/processEvents';

/** Adianta o que a tarefa periódica faria, para o cliente não esperar. Falha aqui não perde nada. */
export async function runPending(): Promise<void> {
  const db = getDb();
  const gateway = getGateway();
  const now = new Date();
  try {
    await processEvents(db, gateway, now);
    await runOutbox(db, { mailer: getMailer(), gateway, appUrl: parseEnv(process.env).APP_URL }, now);
  } catch (error) {
    console.error(`Tarefas pendentes falharam: ${error instanceof Error ? error.name : 'erro desconhecido'}`);
  }
}
