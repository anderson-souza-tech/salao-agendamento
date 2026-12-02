import { DateTime } from 'luxon';
import { BLOCK_MIN, ZONE, type Shift } from './availability';
import { parseId } from './params';

export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: string[] };

export const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'] as const;

const MAX_PRICE_CENTS = 9_999_999;
const MAX_DURATION_MIN = 480;
const MAX_TIME_OFF_DAYS = 366;

const text = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === 'string' ? value.trim() : '';
};

function result<T>(errors: string[], value: () => T): Parsed<T> {
  return errors.length > 0 ? { ok: false, errors } : { ok: true, value: value() };
}

/** Preço em reais, no formato brasileiro, para centavos. */
export function parsePrice(input: string): number | null {
  const match = /^(?:R\$\s*)?(\d{1,3}(?:\.\d{3})+|\d{1,5})(?:,(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const cents = Number(match[1]!.replaceAll('.', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents > 0 && cents <= MAX_PRICE_CENTS ? cents : null;
}

export type ServiceData = {
  name: string;
  description: string;
  categoryId: number;
  durationMin: number;
  priceCents: number;
  active: boolean;
};

export function parseName(form: FormData): string | null {
  const name = text(form, 'name');
  return name.length >= 1 && name.length <= 100 ? name : null;
}

export function parseService(form: FormData): Parsed<ServiceData> {
  const name = parseName(form);
  const description = text(form, 'description');
  const categoryId = parseId(form.get('categoryId'));
  const durationMin = parseId(form.get('durationMin'));
  const priceCents = parsePrice(text(form, 'price'));
  const errors: string[] = [];
  if (name === null) errors.push('Informe o nome, com até 100 letras.');
  if (description.length > 1000) errors.push('A descrição pode ter até 1000 letras.');
  if (categoryId === null) errors.push('Escolha a categoria.');
  if (durationMin === null || durationMin % BLOCK_MIN !== 0 || durationMin > MAX_DURATION_MIN) {
    errors.push('A duração deve ser múltipla de 15 minutos, até 8 horas.');
  }
  if (priceCents === null) errors.push('Informe o preço em reais, como 80,00.');
  return result(errors, () => ({
    name: name!, description, categoryId: categoryId!, durationMin: durationMin!, priceCents: priceCents!, active: form.get('active') === 'on',
  }));
}

function parseTime(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  const minutes = match ? Number(match[1]) * 60 + Number(match[2]) : null;
  return minutes !== null && minutes % BLOCK_MIN === 0 ? minutes : null;
}

/** Até dois intervalos por dia: campos `<dia>-a-inicio`, `<dia>-a-fim`, `<dia>-b-inicio`, `<dia>-b-fim`. */
export function parseShifts(form: FormData): Parsed<Shift[]> {
  const shifts: Shift[] = [];
  const errors: string[] = [];
  for (const [weekday, label] of WEEKDAYS.entries()) {
    const day: Shift[] = [];
    let valid = true;
    for (const part of ['a', 'b']) {
      const from = text(form, `${weekday}-${part}-inicio`);
      const to = text(form, `${weekday}-${part}-fim`);
      if (from === '' && to === '') continue;
      const startMin = parseTime(from);
      const endMin = parseTime(to);
      if (startMin === null || endMin === null || startMin >= endMin) valid = false;
      else day.push({ weekday, startMin, endMin });
    }
    const [a, b] = day;
    if (a && b && a.startMin < b.endMin && b.startMin < a.endMin) valid = false;
    if (valid) shifts.push(...day);
    else errors.push(`Confira o expediente de ${label}: início antes do fim, de 15 em 15 minutos e sem sobreposição.`);
  }
  return result(errors, () => shifts);
}

/** Campo datetime-local, no horário do salão. */
export function parseLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = DateTime.fromISO(value, { zone: ZONE });
  return date.isValid ? date.toJSDate() : null;
}

export type TimeOffData = { professionalId: number; startsAt: Date; endsAt: Date; reason: string | null };

export function parseTimeOff(form: FormData, now: Date): Parsed<TimeOffData> {
  const professionalId = parseId(form.get('professionalId'));
  const startsAt = parseLocal(text(form, 'startsAt'));
  const endsAt = parseLocal(text(form, 'endsAt'));
  const reason = text(form, 'reason');
  const errors: string[] = [];
  if (professionalId === null) errors.push('Escolha o profissional.');
  if (!startsAt || !endsAt || startsAt >= endsAt) errors.push('Informe início e fim, com o início antes do fim.');
  else if (endsAt <= now) errors.push('Este período já passou.');
  else if (endsAt.getTime() - startsAt.getTime() > MAX_TIME_OFF_DAYS * 86_400_000) errors.push('O bloqueio pode ter até um ano.');
  if (reason.length > 190) errors.push('O motivo pode ter até 190 letras.');
  return result(errors, () => ({ professionalId: professionalId!, startsAt: startsAt!, endsAt: endsAt!, reason: reason || null }));
}
