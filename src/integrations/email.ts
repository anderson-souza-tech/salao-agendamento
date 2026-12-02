import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createTransport } from 'nodemailer';
import { parseEnv } from '@/env';

export type Mail = { to: string; subject: string; text: string };
export interface Mailer {
  send(mail: Mail): Promise<void>;
}

/** Grava as mensagens em disco. Só é aceito em endereço local (ver env.ts). */
const fileMailer: Mailer = {
  async send(mail) {
    await mkdir('.mail', { recursive: true });
    await writeFile(`.mail/${Date.now()}-${randomUUID()}.json`, JSON.stringify(mail, null, 2));
  },
};

function smtpMailer(url: string, from: string): Mailer {
  const transport = createTransport({ url, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 });
  return {
    async send(mail) {
      await transport.sendMail({ ...mail, from });
    },
  };
}

export function getMailer(): Mailer {
  const env = parseEnv(process.env);
  return env.MAIL_MODE === 'file' ? fileMailer : smtpMailer(env.SMTP_URL!, env.MAIL_FROM!);
}
