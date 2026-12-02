import { after } from 'next/server';
import { runPending } from '@/background';
import { getDb } from '@/db';
import { parseEnv } from '@/env';
import { receiveWebhook } from '@/services/recordEvent';

export async function POST(request: Request) {
  const status = await receiveWebhook(getDb(), request, parseEnv(process.env).MP_WEBHOOK_SECRET, new Date());
  // Processa depois de responder; se falhar, a tarefa periódica tenta de novo.
  if (status === 200) after(runPending);
  return new Response(null, { status });
}
