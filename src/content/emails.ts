import { longDate, money, time } from '@/format';
import { SALON } from './salon';

export type EmailKind = 'email.confirmation' | 'email.rescheduled' | 'email.canceled' | 'email.late_refund' | 'email.reminder';

type Data = {
  service: string;
  professional: string;
  startsAt: Date;
  priceCents: number;
  isRefunding: boolean;
  /** Já usou a remarcação única com menos de 24h: sem reembolso e sem nova remarcação. */
  isLateRescheduled: boolean;
  manageUrl: string;
};

export function isEmailKind(kind: string): kind is EmailKind {
  return Object.hasOwn(TEMPLATES, kind);
}

/** Só texto simples: nada do que o cliente digitou entra na mensagem. */
export function buildEmail(kind: EmailKind, data: Data): { subject: string; text: string } {
  const { subject, lines } = TEMPLATES[kind](data);
  return { subject: `${subject} | ${SALON.name}`, text: [...lines, '', SALON.name].join('\n') };
}

const details = (d: Data) => [
  `Serviço: ${d.service}`,
  `Profissional: ${d.professional}`,
  `Data: ${longDate(d.startsAt)}, às ${time(d.startsAt)}`,
  `Valor: ${money(d.priceCents)}`,
  `Endereço: ${SALON.address}`,
];
const manage = (d: Data) => [
  '',
  'Para ver, remarcar ou cancelar (não compartilhe este link):',
  d.manageUrl,
  '',
  ...(d.isLateRescheduled
    ? ['Este agendamento já foi remarcado com menos de 24 horas: não pode ser remarcado de novo nem cancelado com reembolso.']
    : [
        'Com 24 horas ou mais de antecedência, você pode remarcar ou cancelar com reembolso integral.',
        'Com menos de 24 horas, você ainda pode remarcar uma única vez, sem reembolso.',
      ]),
];

const TEMPLATES: Record<EmailKind, (d: Data) => { subject: string; lines: string[] }> = {
  'email.confirmation': (d) => ({
    subject: 'Agendamento confirmado',
    lines: ['Seu agendamento está confirmado.', '', ...details(d), ...manage(d)],
  }),
  'email.rescheduled': (d) => ({
    subject: 'Agendamento remarcado',
    lines: ['Seu agendamento foi remarcado.', '', ...details(d), ...manage(d)],
  }),
  'email.reminder': (d) => ({
    subject: 'Lembrete do seu horário',
    lines: ['Lembrete: seu horário está chegando.', '', ...details(d), '', 'Para ver seu agendamento (não compartilhe este link):', d.manageUrl],
  }),
  'email.canceled': (d) => ({
    subject: 'Agendamento cancelado',
    lines: [
      'Seu agendamento foi cancelado.',
      '',
      ...details(d),
      '',
      d.isRefunding ? `O reembolso de ${money(d.priceCents)} foi solicitado.` : 'Este cancelamento não tem reembolso.',
    ],
  }),
  'email.late_refund': (d) => ({
    subject: 'Horário indisponível: pagamento devolvido',
    lines: [
      'Seu pagamento chegou depois do prazo e o horário já não estava disponível.',
      `O reembolso integral de ${money(d.priceCents)} foi solicitado. Você pode escolher outro horário no site.`,
      '',
      ...details(d),
    ],
  }),
};
